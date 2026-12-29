import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { and, desc, eq, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { stringifyCsv } from "../common/csv.util.js";
import { DRIZZLE_DB } from "../db/db.module.js";
import {
  products,
  productVariants,
  stockLedger,
  users,
  type Database,
} from "../db/index.js";
import type { ListLedgerQuery } from "./stock-ledger.dto.js";

export type DbTransaction = Parameters<
  Parameters<Database["transaction"]>[0]
>[0];

export interface RecordStockMovementParams {
  workspaceId: string;
  variantId: string;
  movementType: "IN" | "OUT" | "ADJUSTMENT";
  quantityDelta: number;
  referenceType: "SALES_ORDER" | "PURCHASE_ORDER" | "MANUAL";
  referenceId?: string | null;
  note?: string | null;
  createdBy?: string | null;
}

const cursorPayloadSchema = z.object({
  createdAt: z.string().datetime(),
  id: z.string().uuid(),
});

function encodeLedgerCursor(createdAt: Date, id: string): string {
  return Buffer.from(
    JSON.stringify({ createdAt: createdAt.toISOString(), id }),
  ).toString("base64url");
}

function decodeLedgerCursor(rawCursor: string): { createdAt: Date; id: string } {
  try {
    const json = JSON.parse(
      Buffer.from(rawCursor, "base64url").toString("utf8"),
    ) as unknown;
    const parsed = cursorPayloadSchema.parse(json);
    const date = new Date(parsed.createdAt);
    if (Number.isNaN(date.getTime())) {
      throw new Error("Invalid cursor timestamp");
    }
    return { createdAt: date, id: parsed.id };
  } catch {
    throw new BadRequestException("Invalid pagination cursor");
  }
}

@Injectable()
export class StockLedgerService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: Database) {}

  /**
   * Executes a stock movement inside an existing ACID transaction using
   * `SELECT ... FOR UPDATE` row-level locking on `product_variants`.
   *
   * This is the ONLY code path allowed to mutate `product_variants.current_stock`.
   */
  async recordMovementInTx(
    tx: DbTransaction,
    params: RecordStockMovementParams,
  ) {
    if (!Number.isInteger(params.quantityDelta) || params.quantityDelta === 0) {
      throw new BadRequestException(
        "quantityDelta must be a non-zero integer",
      );
    }
    if (params.movementType === "IN" && params.quantityDelta <= 0) {
      throw new BadRequestException(
        "IN movement requires a positive quantityDelta",
      );
    }
    if (params.movementType === "OUT" && params.quantityDelta >= 0) {
      throw new BadRequestException(
        "OUT movement requires a negative quantityDelta",
      );
    }

    // 1. Acquire a row-level exclusive lock (`FOR UPDATE`) scoped strictly to workspaceId.
    // Concurrent orders on the same variant serialize right here instead of reading stale stock.
    const [variant] = await tx
      .select()
      .from(productVariants)
      .where(
        and(
          eq(productVariants.id, params.variantId),
          eq(productVariants.workspaceId, params.workspaceId),
        ),
      )
      .for("update");

    if (!variant) {
      throw new NotFoundException(
        "Product variant not found in this workspace",
      );
    }

    // 2. Compute deterministic next balance and block overselling.
    const previousStock = variant.currentStock;
    const nextBalance = previousStock + params.quantityDelta;

    if (nextBalance < 0) {
      throw new BadRequestException(
        `Insufficient stock for SKU "${variant.sku}": available ${previousStock}, attempted delta ${params.quantityDelta}`,
      );
    }

    // 3. Append immutable ledger entry FIRST inside the transaction.
    // Use `clock_timestamp()` (not `now()`, which freezes at `BEGIN` before waiting on `FOR UPDATE`)
    // so `created_at` reflects the exact microsecond the lock was acquired and balance was computed.
    const [ledgerEntry] = await tx
      .insert(stockLedger)
      .values({
        workspaceId: params.workspaceId,
        variantId: params.variantId,
        movementType: params.movementType,
        quantityDelta: params.quantityDelta,
        balanceAfter: nextBalance,
        referenceType: params.referenceType,
        referenceId: params.referenceId ?? null,
        note: params.note ?? null,
        createdBy: params.createdBy ?? null,
        createdAt: sql`clock_timestamp()`,
      })
      .returning();

    // 4. Atomically synchronize cached `current_stock` alongside the ledger entry.
    await tx
      .update(productVariants)
      .set({
        currentStock: nextBalance,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(productVariants.id, params.variantId),
          eq(productVariants.workspaceId, params.workspaceId),
        ),
      );

    return {
      ledgerEntry,
      stockSummary: {
        variantId: variant.id,
        sku: variant.sku,
        previousStock,
        currentStock: nextBalance,
        lowStockThreshold: variant.lowStockThreshold,
        isLowStock: nextBalance <= variant.lowStockThreshold,
      },
    };
  }

  /**
   * Standalone wrapper that opens its own ACID transaction for manual movements.
   */
  async recordMovement(params: RecordStockMovementParams) {
    return this.db.transaction((tx) => this.recordMovementInTx(tx, params));
  }

  /**
   * Keyset (cursor) pagination over `stock_ledger` backed by
   * `stock_ledger_workspace_created_idx (workspace_id, created_at DESC, id DESC)`.
   */
  async listMovements(workspaceId: string, query: ListLedgerQuery) {
    const conditions = [eq(stockLedger.workspaceId, workspaceId)];

    if (query.variantId) {
      conditions.push(eq(stockLedger.variantId, query.variantId));
    }

    if (query.movementType) {
      conditions.push(eq(stockLedger.movementType, query.movementType));
    }

    if (query.cursor) {
      const decoded = decodeLedgerCursor(query.cursor);
      const cursorCondition = or(
        lt(stockLedger.createdAt, decoded.createdAt),
        and(
          eq(stockLedger.createdAt, decoded.createdAt),
          lt(stockLedger.id, decoded.id),
        ),
      );
      if (cursorCondition) {
        conditions.push(cursorCondition);
      }
    }

    const rows = await this.db
      .select({
        id: stockLedger.id,
        workspaceId: stockLedger.workspaceId,
        variantId: stockLedger.variantId,
        sku: productVariants.sku,
        variantAttributes: productVariants.attributes,
        productId: products.id,
        productName: products.name,
        movementType: stockLedger.movementType,
        quantityDelta: stockLedger.quantityDelta,
        balanceAfter: stockLedger.balanceAfter,
        referenceType: stockLedger.referenceType,
        referenceId: stockLedger.referenceId,
        note: stockLedger.note,
        createdBy: stockLedger.createdBy,
        createdByName: users.fullName,
        createdAt: stockLedger.createdAt,
      })
      .from(stockLedger)
      .innerJoin(
        productVariants,
        eq(stockLedger.variantId, productVariants.id),
      )
      .innerJoin(products, eq(productVariants.productId, products.id))
      .leftJoin(users, eq(stockLedger.createdBy, users.id))
      .where(and(...conditions))
      .orderBy(desc(stockLedger.createdAt), desc(stockLedger.id))
      .limit(query.limit + 1);

    const hasMore = rows.length > query.limit;
    const items = hasMore ? rows.slice(0, query.limit) : rows;
    const lastItem = items[items.length - 1];

    return {
      items,
      hasMore,
      nextCursor:
        hasMore && lastItem
          ? encodeLedgerCursor(lastItem.createdAt, lastItem.id)
          : null,
    };
  }

  async exportMovementsCsv(workspaceId: string, limit = 1000): Promise<string> {
    const { items } = await this.listMovements(workspaceId, {
      limit: Math.min(Math.max(limit, 1), 5000),
    });

    // Note: listMovements caps query param at 100 via DTO, while service supports up to 5000 internally
    const headers = [
      "created_at",
      "sku",
      "product_name",
      "movement_type",
      "quantity_delta",
      "balance_after",
      "reference_type",
      "reference_id",
      "created_by_name",
      "note",
    ];

    const rows = items.map((item) => [
      item.createdAt.toISOString(),
      item.sku,
      item.productName,
      item.movementType,
      item.quantityDelta,
      item.balanceAfter,
      item.referenceType,
      item.referenceId ?? "",
      item.createdByName ?? "",
      item.note ?? "",
    ]);

    return stringifyCsv(headers, rows);
  }
}
