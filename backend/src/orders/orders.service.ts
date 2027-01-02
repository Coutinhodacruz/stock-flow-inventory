import { randomBytes } from "node:crypto";
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { generateOrderPdfBuffer } from "../common/pdf.util.js";
import { DRIZZLE_DB } from "../db/db.module.js";
import {
  activityLogs,
  orderItems,
  products,
  productVariants,
  purchaseOrders,
  salesOrders,
  suppliers,
  type Database,
} from "../db/index.js";
import { StockLedgerService } from "../ledger/stock-ledger.service.js";
import type {
  CreatePurchaseOrderInput,
  CreateSalesOrderInput,
  ListOrdersQuery,
  OrderLineItemInput,
  TransitionOrderStatusInput,
} from "./orders.dto.js";

type OrderStatus = "DRAFT" | "CONFIRMED" | "FULFILLED" | "CANCELLED";

const uuidSchema = z.string().uuid();

function assertValidUuid(id: string, label: string): void {
  if (!uuidSchema.safeParse(id).success) {
    throw new BadRequestException(`Invalid ${label} UUID format`);
  }
}

function generateOrderNumber(prefix: "SO" | "PO"): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  const rand = randomBytes(3).toString("hex").toUpperCase();
  return `${prefix}-${y}${m}${d}-${rand}`;
}

/**
 * Explicit finite state machine transitions:
 *   DRAFT     -> CONFIRMED | CANCELLED
 *   CONFIRMED -> FULFILLED | CANCELLED
 *   FULFILLED -> (terminal)
 *   CANCELLED -> (terminal)
 */
const ALLOWED_TRANSITIONS: Record<OrderStatus, ReadonlyArray<OrderStatus>> = {
  DRAFT: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["FULFILLED", "CANCELLED"],
  FULFILLED: [],
  CANCELLED: [],
};

function assertValidStateTransition(
  current: OrderStatus,
  next: OrderStatus,
): void {
  if (!ALLOWED_TRANSITIONS[current].includes(next)) {
    throw new BadRequestException(
      `Invalid order status transition from ${current} to ${next}`,
    );
  }
}

function ensureNoDuplicateVariants(items: OrderLineItemInput[]): void {
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.variantId)) {
      throw new BadRequestException(
        `Duplicate variantId "${item.variantId}" in order items — combine quantities onto a single line item`,
      );
    }
    seen.add(item.variantId);
  }
}

@Injectable()
export class OrdersService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database,
    @Inject(StockLedgerService)
    private readonly stockLedgerService: StockLedgerService,
  ) {}

  private async loadEnrichedLineItems(
    workspaceId: string,
    orderType: "SALES_ORDER" | "PURCHASE_ORDER",
    orderId: string,
  ) {
    const rows = await this.db
      .select({
        id: orderItems.id,
        variantId: orderItems.variantId,
        sku: productVariants.sku,
        attributes: productVariants.attributes,
        productName: products.name,
        quantity: orderItems.quantity,
        unitPriceMinor: orderItems.unitPriceMinor,
      })
      .from(orderItems)
      .innerJoin(
        productVariants,
        eq(orderItems.variantId, productVariants.id),
      )
      .innerJoin(products, eq(productVariants.productId, products.id))
      .where(
        and(
          eq(orderItems.workspaceId, workspaceId),
          eq(orderItems.orderType, orderType),
          eq(orderItems.orderId, orderId),
        ),
      )
      .orderBy(asc(productVariants.sku));

    return rows.map((r) => ({
      ...r,
      lineTotalMinor: r.quantity * r.unitPriceMinor,
    }));
  }

  // -------------------------------------------------------------------------
  // Sales Orders (Customer Outbound)
  // -------------------------------------------------------------------------

  async createSalesOrder(
    workspaceId: string,
    userId: string,
    input: CreateSalesOrderInput,
  ) {
    ensureNoDuplicateVariants(input.items);

    const createdId = await this.db.transaction(async (tx) => {
      const variantIds = input.items.map((i) => i.variantId);
      const variants = await tx
        .select()
        .from(productVariants)
        .where(
          and(
            eq(productVariants.workspaceId, workspaceId),
            inArray(productVariants.id, variantIds),
          ),
        );

      if (variants.length !== variantIds.length) {
        throw new NotFoundException(
          "One or more variantIds do not exist in this workspace",
        );
      }

      const variantById = new Map(variants.map((v) => [v.id, v]));
      let totalAmountMinor = 0;

      const resolvedLines = input.items.map((item) => {
        const variant = variantById.get(item.variantId)!;
        const unitPriceMinor =
          item.unitPriceMinor ?? variant.sellingPriceMinor;
        totalAmountMinor += item.quantity * unitPriceMinor;
        return {
          variantId: item.variantId,
          quantity: item.quantity,
          unitPriceMinor,
        };
      });

      const orderNumber = generateOrderNumber("SO");
      const [order] = await tx
        .insert(salesOrders)
        .values({
          workspaceId,
          orderNumber,
          partyName: input.partyName,
          partyEmail: input.partyEmail ?? null,
          status: "DRAFT",
          channel: input.channel,
          totalAmountMinor,
          notes: input.notes ?? null,
          createdBy: userId,
        })
        .returning();

      await tx.insert(orderItems).values(
        resolvedLines.map((line) => ({
          workspaceId,
          orderId: order.id,
          orderType: "SALES_ORDER" as const,
          variantId: line.variantId,
          quantity: line.quantity,
          unitPriceMinor: line.unitPriceMinor,
        })),
      );

      await tx.insert(activityLogs).values({
        workspaceId,
        actorUserId: userId,
        eventType: "SALES_ORDER_CREATED",
        summary: `Created draft Sales Order ${orderNumber} for ${input.partyName} via ${input.channel}`,
        metadata: {
          orderId: order.id,
          orderNumber,
          channel: input.channel,
          totalAmountMinor,
        },
      });

      return order.id;
    });

    return this.getSalesOrderById(workspaceId, createdId);
  }

  async listSalesOrders(workspaceId: string, query: ListOrdersQuery) {
    const conditions = [eq(salesOrders.workspaceId, workspaceId)];
    if (query.status) {
      conditions.push(eq(salesOrders.status, query.status));
    }
    if (query.channel) {
      conditions.push(eq(salesOrders.channel, query.channel));
    }

    const whereClause = and(...conditions);
    const [{ total }] = await this.db
      .select({ total: count() })
      .from(salesOrders)
      .where(whereClause);

    const items = await this.db
      .select()
      .from(salesOrders)
      .where(whereClause)
      .orderBy(desc(salesOrders.createdAt))
      .limit(query.limit)
      .offset(query.offset);

    return {
      items,
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  async getSalesOrderById(workspaceId: string, orderId: string) {
    assertValidUuid(orderId, "orderId");

    const [order] = await this.db
      .select()
      .from(salesOrders)
      .where(
        and(
          eq(salesOrders.id, orderId),
          eq(salesOrders.workspaceId, workspaceId),
        ),
      )
      .limit(1);

    if (!order) {
      throw new NotFoundException("Sales order not found in this workspace");
    }

    const items = await this.loadEnrichedLineItems(
      workspaceId,
      "SALES_ORDER",
      order.id,
    );

    return {
      ...order,
      items,
    };
  }

  /**
   * Sales Order State Machine:
   * - `DRAFT -> CONFIRMED`: Atomically locks & deducts (`OUT`) stock for all line items.
   * - `CONFIRMED -> FULFILLED`: Marks order delivered (stock was already reserved at CONFIRMED).
   * - `CONFIRMED -> CANCELLED`: Atomically reverses (`IN`) previously deducted stock back into inventory.
   * - `DRAFT -> CANCELLED`: Cancels draft with zero stock impact.
   */
  async transitionSalesOrderStatus(
    workspaceId: string,
    orderId: string,
    userId: string,
    input: TransitionOrderStatusInput,
  ) {
    assertValidUuid(orderId, "orderId");

    await this.db.transaction(async (tx) => {
      // 1. Lock the order row first so concurrent clicks on "Confirm" cannot double-deduct!
      const [order] = await tx
        .select()
        .from(salesOrders)
        .where(
          and(
            eq(salesOrders.id, orderId),
            eq(salesOrders.workspaceId, workspaceId),
          ),
        )
        .for("update");

      if (!order) {
        throw new NotFoundException("Sales order not found in this workspace");
      }

      assertValidStateTransition(order.status, input.status);

      const lines = await tx
        .select()
        .from(orderItems)
        .where(
          and(
            eq(orderItems.workspaceId, workspaceId),
            eq(orderItems.orderType, "SALES_ORDER"),
            eq(orderItems.orderId, order.id),
          ),
        );

      // Sort by variantId ascending before acquiring `FOR UPDATE` row locks to prevent deadlocks!
      const sortedLines = [...lines].sort((a, b) =>
        a.variantId.localeCompare(b.variantId),
      );

      if (order.status === "DRAFT" && input.status === "CONFIRMED") {
        for (const line of sortedLines) {
          const movement = await this.stockLedgerService.recordMovementInTx(
            tx,
            {
              workspaceId,
              variantId: line.variantId,
              movementType: "OUT",
              quantityDelta: -line.quantity,
              referenceType: "SALES_ORDER",
              referenceId: order.id,
              note:
                input.note ?? `Reserved/deducted for Sales Order ${order.orderNumber}`,
              createdBy: userId,
            },
          );

          if (movement.stockSummary.isLowStock) {
            await tx.insert(activityLogs).values({
              workspaceId,
              actorUserId: userId,
              eventType: "LOW_STOCK_ALERT",
              summary: `Low stock alert: SKU ${movement.stockSummary.sku} dropped to ${movement.stockSummary.currentStock} unit(s) after Sales Order ${order.orderNumber}`,
              metadata: {
                orderId: order.id,
                orderNumber: order.orderNumber,
                sku: movement.stockSummary.sku,
                variantId: line.variantId,
                currentStock: movement.stockSummary.currentStock,
                lowStockThreshold: movement.stockSummary.lowStockThreshold,
              },
            });
          }
        }
      } else if (order.status === "CONFIRMED" && input.status === "CANCELLED") {
        // Compensating reversal entries restore stock cleanly without deleting audit history
        for (const line of sortedLines) {
          await this.stockLedgerService.recordMovementInTx(tx, {
            workspaceId,
            variantId: line.variantId,
            movementType: "IN",
            quantityDelta: line.quantity,
            referenceType: "SALES_ORDER",
            referenceId: order.id,
            note:
              input.note ??
              `Stock reversal for cancelled Sales Order ${order.orderNumber}`,
            createdBy: userId,
          });
        }
      }

      await tx
        .update(salesOrders)
        .set({
          status: input.status,
          updatedAt: new Date(),
        })
        .where(eq(salesOrders.id, order.id));

      await tx.insert(activityLogs).values({
        workspaceId,
        actorUserId: userId,
        eventType: `SALES_ORDER_${input.status}`,
        summary: `Sales Order ${order.orderNumber} transitioned from ${order.status} to ${input.status}`,
        metadata: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          previousStatus: order.status,
          newStatus: input.status,
        },
      });
    });

    return this.getSalesOrderById(workspaceId, orderId);
  }

  async generateSalesInvoicePdf(
    workspaceId: string,
    workspaceMeta: {
      name: string;
      currencyCode: string;
      city?: string | null;
      country?: string | null;
      address?: string | null;
      phone?: string | null;
      businessEmail?: string | null;
      taxId?: string | null;
    },
    orderId: string,
  ) {
    const order = await this.getSalesOrderById(workspaceId, orderId);
    const location = [workspaceMeta.city, workspaceMeta.country]
      .filter(Boolean)
      .join(", ");
    const workspaceDetails = [
      workspaceMeta.address,
      location || null,
      workspaceMeta.phone,
      workspaceMeta.taxId ? `Tax ID: ${workspaceMeta.taxId}` : null,
    ]
      .filter(Boolean)
      .join(" | ");

    const pdfBuffer = generateOrderPdfBuffer({
      documentTitle: "INVOICE",
      workspaceName: workspaceMeta.name,
      workspaceDetails: workspaceDetails || null,
      currencyCode: workspaceMeta.currencyCode,
      orderNumber: order.orderNumber,
      orderChannel: order.channel,
      status: order.status,
      issueDateIso: order.createdAt.toISOString(),
      counterpartyLabel: "BILL TO",
      counterpartyName: order.partyName,
      counterpartyContact: order.partyEmail,
      notes: order.notes,
      items: order.items.map((item) => {
        const attrSummary = Object.entries(item.attributes ?? {})
          .map(([k, v]) => `${k}: ${v}`)
          .join(", ");
        return {
          sku: item.sku,
          description: attrSummary
            ? `${item.productName} (${attrSummary})`
            : item.productName,
          quantity: item.quantity,
          unitPriceMinor: item.unitPriceMinor,
          lineTotalMinor: item.lineTotalMinor,
        };
      }),
      totalAmountMinor: order.totalAmountMinor,
    });

    return {
      pdfBuffer,
      fileName: `invoice-${order.orderNumber}.pdf`,
    };
  }

  // -------------------------------------------------------------------------
  // Purchase Orders (Supplier Inbound Restock)
  // -------------------------------------------------------------------------

  async createPurchaseOrder(
    workspaceId: string,
    userId: string,
    input: CreatePurchaseOrderInput,
  ) {
    ensureNoDuplicateVariants(input.items);

    const createdId = await this.db.transaction(async (tx) => {
      const [supplier] = await tx
        .select()
        .from(suppliers)
        .where(
          and(
            eq(suppliers.id, input.supplierId),
            eq(suppliers.workspaceId, workspaceId),
          ),
        )
        .limit(1);

      if (!supplier) {
        throw new NotFoundException("Supplier not found in this workspace");
      }

      const variantIds = input.items.map((i) => i.variantId);
      const variants = await tx
        .select()
        .from(productVariants)
        .where(
          and(
            eq(productVariants.workspaceId, workspaceId),
            inArray(productVariants.id, variantIds),
          ),
        );

      if (variants.length !== variantIds.length) {
        throw new NotFoundException(
          "One or more variantIds do not exist in this workspace",
        );
      }

      const variantById = new Map(variants.map((v) => [v.id, v]));
      let totalAmountMinor = 0;

      const resolvedLines = input.items.map((item) => {
        const variant = variantById.get(item.variantId)!;
        const unitPriceMinor = item.unitPriceMinor ?? variant.costPriceMinor;
        totalAmountMinor += item.quantity * unitPriceMinor;
        return {
          variantId: item.variantId,
          quantity: item.quantity,
          unitPriceMinor,
        };
      });

      const orderNumber = generateOrderNumber("PO");
      const [po] = await tx
        .insert(purchaseOrders)
        .values({
          workspaceId,
          orderNumber,
          supplierId: supplier.id,
          status: "DRAFT",
          totalAmountMinor,
          notes: input.notes ?? null,
          createdBy: userId,
        })
        .returning();

      await tx.insert(orderItems).values(
        resolvedLines.map((line) => ({
          workspaceId,
          orderId: po.id,
          orderType: "PURCHASE_ORDER" as const,
          variantId: line.variantId,
          quantity: line.quantity,
          unitPriceMinor: line.unitPriceMinor,
        })),
      );

      await tx.insert(activityLogs).values({
        workspaceId,
        actorUserId: userId,
        eventType: "PURCHASE_ORDER_CREATED",
        summary: `Created draft Purchase Order ${orderNumber} for supplier ${supplier.name}`,
        metadata: {
          orderId: po.id,
          orderNumber,
          supplierName: supplier.name,
          totalAmountMinor,
        },
      });

      return po.id;
    });

    return this.getPurchaseOrderById(workspaceId, createdId);
  }

  async listPurchaseOrders(workspaceId: string, query: ListOrdersQuery) {
    const conditions = [eq(purchaseOrders.workspaceId, workspaceId)];
    if (query.status) {
      conditions.push(eq(purchaseOrders.status, query.status));
    }

    const whereClause = and(...conditions);
    const [{ total }] = await this.db
      .select({ total: count() })
      .from(purchaseOrders)
      .where(whereClause);

    const rows = await this.db
      .select({
        order: purchaseOrders,
        supplierName: suppliers.name,
        supplierEmail: suppliers.contactEmail,
      })
      .from(purchaseOrders)
      .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
      .where(whereClause)
      .orderBy(desc(purchaseOrders.createdAt))
      .limit(query.limit)
      .offset(query.offset);

    return {
      items: rows.map((r) => ({
        ...r.order,
        supplierName: r.supplierName,
        supplierEmail: r.supplierEmail,
      })),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  async getPurchaseOrderById(workspaceId: string, orderId: string) {
    assertValidUuid(orderId, "orderId");

    const [row] = await this.db
      .select({
        order: purchaseOrders,
        supplier: suppliers,
      })
      .from(purchaseOrders)
      .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
      .where(
        and(
          eq(purchaseOrders.id, orderId),
          eq(purchaseOrders.workspaceId, workspaceId),
        ),
      )
      .limit(1);

    if (!row) {
      throw new NotFoundException("Purchase order not found in this workspace");
    }

    const items = await this.loadEnrichedLineItems(
      workspaceId,
      "PURCHASE_ORDER",
      row.order.id,
    );

    return {
      ...row.order,
      supplier: row.supplier,
      items,
    };
  }

  /**
   * Purchase Order State Machine:
   * - `DRAFT -> CONFIRMED`: Sent to supplier (stock NOT added yet—goods are still in transit!).
   * - `CONFIRMED -> FULFILLED`: Physical delivery received -> atomically adds (`IN`) stock to ledger.
   * - `DRAFT | CONFIRMED -> CANCELLED`: Cancelled prior to receipt -> zero stock impact.
   */
  async transitionPurchaseOrderStatus(
    workspaceId: string,
    orderId: string,
    userId: string,
    input: TransitionOrderStatusInput,
  ) {
    assertValidUuid(orderId, "orderId");

    await this.db.transaction(async (tx) => {
      const [po] = await tx
        .select()
        .from(purchaseOrders)
        .where(
          and(
            eq(purchaseOrders.id, orderId),
            eq(purchaseOrders.workspaceId, workspaceId),
          ),
        )
        .for("update");

      if (!po) {
        throw new NotFoundException(
          "Purchase order not found in this workspace",
        );
      }

      assertValidStateTransition(po.status, input.status);

      if (po.status === "CONFIRMED" && input.status === "FULFILLED") {
        const lines = await tx
          .select()
          .from(orderItems)
          .where(
            and(
              eq(orderItems.workspaceId, workspaceId),
              eq(orderItems.orderType, "PURCHASE_ORDER"),
              eq(orderItems.orderId, po.id),
            ),
          );

        const sortedLines = [...lines].sort((a, b) =>
          a.variantId.localeCompare(b.variantId),
        );

        for (const line of sortedLines) {
          await this.stockLedgerService.recordMovementInTx(tx, {
            workspaceId,
            variantId: line.variantId,
            movementType: "IN",
            quantityDelta: line.quantity,
            referenceType: "PURCHASE_ORDER",
            referenceId: po.id,
            note:
              input.note ??
              `Goods received from Purchase Order ${po.orderNumber}`,
            createdBy: userId,
          });
        }
      }

      await tx
        .update(purchaseOrders)
        .set({
          status: input.status,
          updatedAt: new Date(),
        })
        .where(eq(purchaseOrders.id, po.id));

      await tx.insert(activityLogs).values({
        workspaceId,
        actorUserId: userId,
        eventType: `PURCHASE_ORDER_${input.status}`,
        summary: `Purchase Order ${po.orderNumber} transitioned from ${po.status} to ${input.status}`,
        metadata: {
          orderId: po.id,
          orderNumber: po.orderNumber,
          previousStatus: po.status,
          newStatus: input.status,
        },
      });
    });

    return this.getPurchaseOrderById(workspaceId, orderId);
  }

  async generatePurchaseOrderPdf(
    workspaceId: string,
    workspaceMeta: {
      name: string;
      currencyCode: string;
      city?: string | null;
      country?: string | null;
      address?: string | null;
      phone?: string | null;
      businessEmail?: string | null;
      taxId?: string | null;
    },
    orderId: string,
  ) {
    const po = await this.getPurchaseOrderById(workspaceId, orderId);
    const contactParts = [
      po.supplier.contactEmail,
      po.supplier.phone,
      po.supplier.address,
    ].filter(Boolean);
    const location = [workspaceMeta.city, workspaceMeta.country]
      .filter(Boolean)
      .join(", ");
    const workspaceDetails = [
      workspaceMeta.address,
      location || null,
      workspaceMeta.phone,
      workspaceMeta.taxId ? `Tax ID: ${workspaceMeta.taxId}` : null,
    ]
      .filter(Boolean)
      .join(" | ");

    const pdfBuffer = generateOrderPdfBuffer({
      documentTitle: "PURCHASE ORDER",
      workspaceName: workspaceMeta.name,
      workspaceDetails: workspaceDetails || null,
      currencyCode: workspaceMeta.currencyCode,
      orderNumber: po.orderNumber,
      status: po.status,
      issueDateIso: po.createdAt.toISOString(),
      counterpartyLabel: "SUPPLIER",
      counterpartyName: po.supplier.name,
      counterpartyContact: contactParts.join(" | ") || null,
      notes: po.notes,
      items: po.items.map((item) => {
        const attrSummary = Object.entries(item.attributes ?? {})
          .map(([k, v]) => `${k}: ${v}`)
          .join(", ");
        return {
          sku: item.sku,
          description: attrSummary
            ? `${item.productName} (${attrSummary})`
            : item.productName,
          quantity: item.quantity,
          unitPriceMinor: item.unitPriceMinor,
          lineTotalMinor: item.lineTotalMinor,
        };
      }),
      totalAmountMinor: po.totalAmountMinor,
    });

    return {
      pdfBuffer,
      fileName: `purchase-order-${po.orderNumber}.pdf`,
    };
  }
}
