import { z } from "zod";

export const orderLineItemInputSchema = z.object({
  variantId: z.string().uuid("variantId must be a valid UUID"),
  quantity: z
    .number()
    .int("quantity must be an integer")
    .positive("quantity must be > 0")
    .max(100_000),
  /** Optional override in minor units; defaults to variant sellingPriceMinor (SO) or costPriceMinor (PO) */
  unitPriceMinor: z.number().int().min(0).optional(),
});

export type OrderLineItemInput = z.infer<typeof orderLineItemInputSchema>;

export const salesChannelSchema = z.enum([
  "DIRECT",
  "WHATSAPP",
  "INSTAGRAM",
  "TIKTOK",
  "WALK_IN",
  "OTHER",
]);

export type SalesChannel = z.infer<typeof salesChannelSchema>;

export const createSalesOrderSchema = z.object({
  partyName: z
    .string()
    .trim()
    .min(2, "Customer name must be at least 2 characters")
    .max(140),
  partyEmail: z.string().trim().email("Invalid customer email").optional().nullable(),
  channel: salesChannelSchema.default("DIRECT"),
  notes: z.string().trim().max(1000).optional().nullable(),
  items: z
    .array(orderLineItemInputSchema)
    .min(1, "At least one order line item is required")
    .max(100),
});

export type CreateSalesOrderInput = z.infer<typeof createSalesOrderSchema>;

export const createPurchaseOrderSchema = z.object({
  supplierId: z.string().uuid("supplierId must be a valid UUID"),
  notes: z.string().trim().max(1000).optional().nullable(),
  items: z
    .array(orderLineItemInputSchema)
    .min(1, "At least one order line item is required")
    .max(100),
});

export type CreatePurchaseOrderInput = z.infer<typeof createPurchaseOrderSchema>;

export const transitionOrderStatusSchema = z.object({
  status: z.enum(["CONFIRMED", "FULFILLED", "CANCELLED"]),
  note: z.string().trim().max(500).optional(),
});

export type TransitionOrderStatusInput = z.infer<
  typeof transitionOrderStatusSchema
>;

export const listOrdersQuerySchema = z.object({
  status: z
    .enum(["DRAFT", "CONFIRMED", "FULFILLED", "CANCELLED"])
    .optional(),
  channel: salesChannelSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});

export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;
