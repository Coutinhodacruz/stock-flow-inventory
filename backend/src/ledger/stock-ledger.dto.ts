import { z } from "zod";

export const recordMovementSchema = z
  .object({
    variantId: z.string().uuid("variantId must be a valid UUID"),
    movementType: z.enum(["IN", "OUT", "ADJUSTMENT"]),
    quantityDelta: z
      .number()
      .int("quantityDelta must be an integer")
      .refine((n) => n !== 0, "quantityDelta cannot be 0"),
    note: z.string().trim().max(500).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.movementType === "IN" && val.quantityDelta <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["quantityDelta"],
        message: "IN movements require a positive quantityDelta (e.g. 10)",
      });
    }
    if (val.movementType === "OUT" && val.quantityDelta >= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["quantityDelta"],
        message: "OUT movements require a negative quantityDelta (e.g. -5)",
      });
    }
  });

export type RecordMovementInput = z.infer<typeof recordMovementSchema>;

export const listLedgerQuerySchema = z.object({
  variantId: z.string().uuid("variantId must be a valid UUID").optional(),
  movementType: z.enum(["IN", "OUT", "ADJUSTMENT"]).optional(),
  cursor: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export type ListLedgerQuery = z.infer<typeof listLedgerQuerySchema>;
