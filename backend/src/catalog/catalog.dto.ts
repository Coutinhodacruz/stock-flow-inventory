import { z } from "zod";

// ---------------------------------------------------------------------------
// Suppliers DTOs
// ---------------------------------------------------------------------------

export const createSupplierSchema = z.object({
  name: z.string().trim().min(2, "Supplier name must be at least 2 characters").max(120),
  contactEmail: z.string().trim().email("Invalid supplier email").optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
});

export type CreateSupplierInput = z.infer<typeof createSupplierSchema>;

export const updateSupplierSchema = createSupplierSchema
  .partial()
  .refine((obj) => Object.keys(obj).length > 0, {
    message: "At least one field must be provided to update",
  });

export type UpdateSupplierInput = z.infer<typeof updateSupplierSchema>;

// ---------------------------------------------------------------------------
// Variants & Products DTOs
// ---------------------------------------------------------------------------

export const createVariantSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(2, "SKU must be at least 2 characters")
    .max(64)
    .transform((v) => v.toUpperCase()),
  attributes: z.record(z.string(), z.string()).default({}),
  /** Stored in minor currency units (kobo for NGN, cents for USD) */
  costPriceMinor: z.number().int().min(0).optional(),
  sellingPriceMinor: z.number().int().min(0),
  lowStockThreshold: z.number().int().min(0).default(5),
  /** If > 0, recorded via an audited opening-stock IN ledger entry */
  initialStock: z.number().int().min(0).default(0),
});

export type CreateVariantInput = z.infer<typeof createVariantSchema>;

/**
 * Notice `currentStock` is intentionally omitted here:
 * stock counts can ONLY change through StockLedgerService!
 */
export const updateVariantSchema = z
  .object({
    sku: z
      .string()
      .trim()
      .min(2)
      .max(64)
      .transform((v) => v.toUpperCase())
      .optional(),
    attributes: z.record(z.string(), z.string()).optional(),
    costPriceMinor: z.number().int().min(0).optional(),
    sellingPriceMinor: z.number().int().min(0).optional(),
    lowStockThreshold: z.number().int().min(0).optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: "At least one field must be provided to update",
  });

export type UpdateVariantInput = z.infer<typeof updateVariantSchema>;

export const createProductSchema = z.object({
  name: z.string().trim().min(2, "Product name must be at least 2 characters").max(160),
  description: z.string().trim().max(1000).optional().nullable(),
  category: z.string().trim().max(80).optional().nullable(),
  imageUrl: z.string().trim().url("imageUrl must be a valid URL").optional().nullable(),
  variants: z.array(createVariantSchema).max(50).default([]),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;

export const updateProductSchema = z
  .object({
    name: z.string().trim().min(2).max(160).optional(),
    description: z.string().trim().max(1000).optional().nullable(),
    category: z.string().trim().max(80).optional().nullable(),
    imageUrl: z.string().trim().url("imageUrl must be a valid URL").optional().nullable(),
    isActive: z.boolean().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: "At least one field must be provided to update",
  });

export type UpdateProductInput = z.infer<typeof updateProductSchema>;

export const listProductsQuerySchema = z.object({
  search: z.string().trim().min(1).optional(),
  category: z.string().trim().min(1).optional(),
  /** Note: avoid z.coerce.boolean() on query strings because Boolean("false") === true! */
  includeInactive: z
    .enum(["true", "false"])
    .optional()
    .transform((val) => val === "true"),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});

export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;

// ---------------------------------------------------------------------------
// Bulk CSV Import DTOs
// ---------------------------------------------------------------------------

export const importCatalogCsvSchema = z.object({
  csvText: z.string().min(1, "csvText cannot be empty"),
  dryRun: z.boolean().default(false),
});

export type ImportCatalogCsvInput = z.infer<typeof importCatalogCsvSchema>;

