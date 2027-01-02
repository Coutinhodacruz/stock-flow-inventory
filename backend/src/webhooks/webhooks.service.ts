import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { DRIZZLE_DB } from "../db/db.module.js";
import {
  activityLogs,
  productVariants,
  users,
  webhookEvents,
  workspaces,
  type Database,
} from "../db/index.js";
import { StockLedgerService } from "../ledger/stock-ledger.service.js";
import {
  posWebhookPayloadSchema,
  type ListActivityQuery,
} from "./webhooks.dto.js";

const uuidSchema = z.string().uuid();

export function computeWebhookSignature(
  secret: string,
  rawBody: Buffer | string,
): string {
  const digest = createHmac("sha256", secret).update(rawBody).digest("hex");
  return `sha256=${digest}`;
}

function verifySignatureConstantTime(
  secret: string,
  rawBody: Buffer | string,
  providedHeader: string | undefined,
): boolean {
  if (!providedHeader) {
    return false;
  }
  const expected = computeWebhookSignature(secret, rawBody);
  const actualBuf = Buffer.from(providedHeader.trim());
  const expectedBuf = Buffer.from(expected);

  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(actualBuf, expectedBuf);
}

@Injectable()
export class WebhooksService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database,
    @Inject(StockLedgerService)
    private readonly stockLedgerService: StockLedgerService,
  ) {}

  async rotateWebhookSecret(workspaceId: string, actorUserId: string) {
    const newSecret = `whsec_${randomBytes(24).toString("hex")}`;

    await this.db.transaction(async (tx) => {
      await tx
        .update(workspaces)
        .set({
          webhookSecret: newSecret,
          updatedAt: new Date(),
        })
        .where(eq(workspaces.id, workspaceId));

      await tx.insert(activityLogs).values({
        workspaceId,
        actorUserId,
        eventType: "WEBHOOK_SECRET_ROTATED",
        summary: "Rotated POS webhook HMAC signing secret",
        metadata: {},
      });
    });

    return {
      workspaceId,
      webhookSecret: newSecret,
      signatureHeader: "x-stockpulse-signature",
      signatureFormat: "sha256=<hex(HMAC_SHA256(webhookSecret, rawJsonBody))>",
    };
  }

  async ingestPosWebhook(params: {
    workspaceId: string;
    signatureHeader: string | undefined;
    rawBody: Buffer | string;
    parsedBody: unknown;
  }) {
    if (!uuidSchema.safeParse(params.workspaceId).success) {
      throw new BadRequestException("Invalid workspaceId UUID format");
    }

    const [workspace] = await this.db
      .select({
        id: workspaces.id,
        webhookSecret: workspaces.webhookSecret,
      })
      .from(workspaces)
      .where(eq(workspaces.id, params.workspaceId))
      .limit(1);

    if (!workspace || !workspace.webhookSecret) {
      throw new UnauthorizedException(
        "POS webhooks are not enabled for this workspace",
      );
    }

    // 1. Verify HMAC-SHA256 signature BEFORE trusting any payload fields
    const isValidSig = verifySignatureConstantTime(
      workspace.webhookSecret,
      params.rawBody,
      params.signatureHeader,
    );

    if (!isValidSig) {
      throw new UnauthorizedException("Invalid webhook HMAC signature");
    }

    // 2. Validate payload structure with Zod
    const parsed = posWebhookPayloadSchema.safeParse(params.parsedBody);
    if (!parsed.success) {
      throw new BadRequestException({
        message: "Invalid POS webhook payload",
        errors: parsed.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      });
    }

    const payload = parsed.data;

    // 3. Atomic transaction: check idempotency key -> mutate stock ledger -> emit activity + low-stock alert
    return this.db.transaction(async (tx) => {
      const [existingEvent] = await tx
        .select({ id: webhookEvents.id, processedAt: webhookEvents.processedAt })
        .from(webhookEvents)
        .where(
          and(
            eq(webhookEvents.workspaceId, params.workspaceId),
            eq(webhookEvents.externalEventId, payload.eventId),
          ),
        )
        .limit(1);

      if (existingEvent) {
        return {
          status: "duplicate_ignored" as const,
          eventId: payload.eventId,
          processedAt: existingEvent.processedAt,
        };
      }

      const [variant] = await tx
        .select({ id: productVariants.id, sku: productVariants.sku })
        .from(productVariants)
        .where(
          and(
            eq(productVariants.workspaceId, params.workspaceId),
            eq(productVariants.sku, payload.sku),
          ),
        )
        .limit(1);

      if (!variant) {
        throw new NotFoundException(
          `SKU "${payload.sku}" not found in workspace`,
        );
      }

      await tx.insert(webhookEvents).values({
        workspaceId: params.workspaceId,
        externalEventId: payload.eventId,
        eventType: payload.eventType,
        payload: payload as unknown as Record<string, unknown>,
      });

      const isOut = payload.eventType === "POS_SALE";
      const movement = await this.stockLedgerService.recordMovementInTx(tx, {
        workspaceId: params.workspaceId,
        variantId: variant.id,
        movementType: isOut ? "OUT" : "IN",
        quantityDelta: isOut ? -payload.quantity : payload.quantity,
        referenceType: "MANUAL",
        note:
          payload.note ??
          `Webhook ${payload.eventType} (event: ${payload.eventId})`,
      });

      await tx.insert(activityLogs).values({
        workspaceId: params.workspaceId,
        actorUserId: null,
        eventType: payload.eventType,
        summary: `${payload.eventType}: ${isOut ? "-" : "+"}${payload.quantity} on SKU ${variant.sku} (balance: ${movement.stockSummary.currentStock})`,
        metadata: {
          eventId: payload.eventId,
          sku: variant.sku,
          variantId: variant.id,
          quantity: payload.quantity,
          balanceAfter: movement.stockSummary.currentStock,
        },
      });

      // Automatically surface a dedicated LOW_STOCK_ALERT event when stock crosses or sits below threshold
      if (isOut && movement.stockSummary.isLowStock) {
        await tx.insert(activityLogs).values({
          workspaceId: params.workspaceId,
          actorUserId: null,
          eventType: "LOW_STOCK_ALERT",
          summary: `Low stock alert: SKU ${variant.sku} has ${movement.stockSummary.currentStock} unit(s) remaining (threshold: ${movement.stockSummary.lowStockThreshold})`,
          metadata: {
            sku: variant.sku,
            variantId: variant.id,
            currentStock: movement.stockSummary.currentStock,
            lowStockThreshold: movement.stockSummary.lowStockThreshold,
          },
        });
      }

      return {
        status: "processed" as const,
        eventId: payload.eventId,
        ...movement,
      };
    });
  }

  async listWorkspaceActivity(
    workspaceId: string,
    query: ListActivityQuery,
  ) {
    const conditions = [eq(activityLogs.workspaceId, workspaceId)];
    if (query.eventType) {
      conditions.push(eq(activityLogs.eventType, query.eventType));
    }

    return this.db
      .select({
        id: activityLogs.id,
        workspaceId: activityLogs.workspaceId,
        eventType: activityLogs.eventType,
        summary: activityLogs.summary,
        metadata: activityLogs.metadata,
        actorUserId: activityLogs.actorUserId,
        actorName: users.fullName,
        createdAt: activityLogs.createdAt,
      })
      .from(activityLogs)
      .leftJoin(users, eq(activityLogs.actorUserId, users.id))
      .where(and(...conditions))
      .orderBy(desc(activityLogs.createdAt))
      .limit(query.limit);
  }
}
