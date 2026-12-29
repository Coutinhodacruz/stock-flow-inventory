import { z } from "zod";

export const posWebhookPayloadSchema = z.object({
  /** Unique idempotency key from the external POS/scanner so retries never double-deduct */
  eventId: z.string().trim().min(1, "eventId is required").max(128),
  eventType: z.enum(["POS_SALE", "POS_RETURN", "BARCODE_RESTOCK"]),
  sku: z
    .string()
    .trim()
    .min(1, "sku is required")
    .max(64)
    .transform((s) => s.toUpperCase()),
  quantity: z.number().int().positive("quantity must be > 0").max(100_000),
  note: z.string().trim().max(500).optional(),
});

export type PosWebhookPayload = z.infer<typeof posWebhookPayloadSchema>;

export const listActivityQuerySchema = z.object({
  eventType: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export type ListActivityQuery = z.infer<typeof listActivityQuerySchema>;
