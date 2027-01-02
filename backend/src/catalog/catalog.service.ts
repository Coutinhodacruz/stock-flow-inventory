import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  lte,
  or,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import type { WorkspaceRole } from "../auth/auth.types.js";
import { parseCsvRecords, stringifyCsv } from "../common/csv.util.js";
import { DRIZZLE_DB } from "../db/db.module.js";
import {
  activityLogs,
  products,
  productVariants,
  suppliers,
  type Database,
} from "../db/index.js";
import {
  StockLedgerService,
  type DbTransaction,
} from "../ledger/stock-ledger.service.js";
import {
  hasPermission,
  resolvePermissionList,
  type Permission,
} from "../workspaces/permissions.js";
import type {
  CreateProductInput,
  CreateSupplierInput,
  CreateVariantInput,
  ImportCatalogCsvInput,
  ListProductsQuery,
  UpdateProductInput,
  UpdateSupplierInput,
  UpdateVariantInput,
} from "./catalog.dto.js";

const uuidSchema = z.string().uuid();

type VariantRow = typeof productVariants.$inferSelect;
type RoleOrPermissions = WorkspaceRole | ReadonlyArray<Permission>;

function assertValidUuid(id: string, label: string): void {
  if (!uuidSchema.safeParse(id).success) {
    throw new BadRequestException(`Invalid ${label} UUID format`);
  }
}

/**
 * Masks sensitive unit cost and profit margin fields for callers lacking `margins:read`
 * (allows order entry and inventory browsing without exposing owner profit margins).
 */
export function sanitizeVariantForRole(
  variant: VariantRow,
  roleOrPermissions: RoleOrPermissions,
) {
  const canReadMargins = hasPermission(
    resolvePermissionList(roleOrPermissions),
    "margins:read",
  );
  return {
    id: variant.id,
    workspaceId: variant.workspaceId,
    productId: variant.productId,
    sku: variant.sku,
    attributes: variant.attributes,
    costPriceMinor: canReadMargins ? variant.costPriceMinor : null,
    sellingPriceMinor: variant.sellingPriceMinor,
    unitMarginMinor: canReadMargins
      ? variant.sellingPriceMinor - variant.costPriceMinor
      : null,
    lowStockThreshold: variant.lowStockThreshold,
    currentStock: variant.currentStock,
    isLowStock: variant.currentStock <= variant.lowStockThreshold,
    createdAt: variant.createdAt,
    updatedAt: variant.updatedAt,
  };
}

@Injectable()
export class CatalogService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database,
    @Inject(StockLedgerService)
    private readonly stockLedgerService: StockLedgerService,
  ) {}

  // -------------------------------------------------------------------------
  // Suppliers
  // -------------------------------------------------------------------------

  async createSupplier(workspaceId: string, input: CreateSupplierInput) {
    const [supplier] = await this.db
      .insert(suppliers)
      .values({
        workspaceId,
        name: input.name,
        contactEmail: input.contactEmail ?? null,
        phone: input.phone ?? null,
        address: input.address ?? null,
      })
      .returning();
    return supplier;
  }

  async listSuppliers(workspaceId: string) {
    return this.db
      .select()
      .from(suppliers)
      .where(eq(suppliers.workspaceId, workspaceId))
      .orderBy(asc(suppliers.name));
  }

  async updateSupplier(
    workspaceId: string,
    supplierId: string,
    input: UpdateSupplierInput,
  ) {
    assertValidUuid(supplierId, "supplierId");

    const [updated] = await this.db
      .update(suppliers)
      .set(input)
      .where(
        and(
          eq(suppliers.id, supplierId),
          eq(suppliers.workspaceId, workspaceId),
        ),
      )
      .returning();

    if (!updated) {
      throw new NotFoundException("Supplier not found in this workspace");
    }
    return updated;
  }

  // -------------------------------------------------------------------------
  // Products & Variants
  // -------------------------------------------------------------------------

  private async insertVariantWithOpeningStockInTx(
    tx: DbTransaction,
    params: {
      workspaceId: string;
      productId: string;
      userId: string;
      roleOrPermissions: RoleOrPermissions;
      input: CreateVariantInput;
    },
  ): Promise<VariantRow> {
    const canWriteMargins = hasPermission(
      resolvePermissionList(params.roleOrPermissions),
      "margins:write",
    );
    if (
      !canWriteMargins &&
      params.input.costPriceMinor !== undefined &&
      params.input.costPriceMinor > 0
    ) {
      throw new ForbiddenException(
        "Missing permission 'margins:write' to set unit cost prices (profit margin fields)",
      );
    }

    const [existingSku] = await tx
      .select({ id: productVariants.id })
      .from(productVariants)
      .where(
        and(
          eq(productVariants.workspaceId, params.workspaceId),
          eq(productVariants.sku, params.input.sku),
        ),
      )
      .limit(1);

    if (existingSku) {
      throw new ConflictException(
        `SKU "${params.input.sku}" already exists in this workspace`,
      );
    }

    // Always insert at currentStock = 0 first, then record opening stock via the ledger!
    let [created] = await tx
      .insert(productVariants)
      .values({
        workspaceId: params.workspaceId,
        productId: params.productId,
        sku: params.input.sku,
        attributes: params.input.attributes,
        costPriceMinor: params.input.costPriceMinor ?? 0,
        sellingPriceMinor: params.input.sellingPriceMinor,
        lowStockThreshold: params.input.lowStockThreshold,
        currentStock: 0,
      })
      .returning();

    if (params.input.initialStock > 0) {
      const movement = await this.stockLedgerService.recordMovementInTx(tx, {
        workspaceId: params.workspaceId,
        variantId: created.id,
        movementType: "IN",
        quantityDelta: params.input.initialStock,
        referenceType: "MANUAL",
        note: "Initial opening stock",
        createdBy: params.userId,
      });

      created = {
        ...created,
        currentStock: movement.stockSummary.currentStock,
      };
    }

    return created;
  }

  async createProduct(
    workspaceId: string,
    userId: string,
    roleOrPermissions: RoleOrPermissions,
    input: CreateProductInput,
  ) {
    // Catch duplicate SKUs inside the same request payload upfront
    const seenSkus = new Set<string>();
    for (const v of input.variants) {
      if (seenSkus.has(v.sku)) {
        throw new BadRequestException(
          `Duplicate SKU "${v.sku}" in variants payload`,
        );
      }
      seenSkus.add(v.sku);
    }

    return this.db.transaction(async (tx) => {
      const [product] = await tx
        .insert(products)
        .values({
          workspaceId,
          name: input.name,
          description: input.description ?? null,
          category: input.category ?? null,
          imageUrl: input.imageUrl ?? null,
        })
        .returning();

      const createdVariants: VariantRow[] = [];
      for (const variantInput of input.variants) {
        const createdVariant = await this.insertVariantWithOpeningStockInTx(
          tx,
          {
            workspaceId,
            productId: product.id,
            userId,
            roleOrPermissions,
            input: variantInput,
          },
        );
        createdVariants.push(createdVariant);
      }

      return {
        ...product,
        variants: createdVariants.map((v) =>
          sanitizeVariantForRole(v, roleOrPermissions),
        ),
      };
    });
  }

  async listProducts(
    workspaceId: string,
    roleOrPermissions: RoleOrPermissions,
    query: ListProductsQuery,
  ) {
    const conditions = [eq(products.workspaceId, workspaceId)];

    if (!query.includeInactive) {
      conditions.push(eq(products.isActive, true));
    }

    if (query.category) {
      conditions.push(eq(products.category, query.category));
    }

    if (query.search) {
      const escapedSearch = query.search.replace(/[\\%_]/g, "\\$&");
      const pattern = `%${escapedSearch}%`;
      const matchingVariantProducts = await this.db
        .selectDistinct({ productId: productVariants.productId })
        .from(productVariants)
        .where(
          and(
            eq(productVariants.workspaceId, workspaceId),
            ilike(productVariants.sku, pattern),
          ),
        );

      const matchingProductIds = matchingVariantProducts.map(
        (r) => r.productId,
      );

      const searchClause =
        matchingProductIds.length > 0
          ? or(
              ilike(products.name, pattern),
              ilike(products.category, pattern),
              inArray(products.id, matchingProductIds),
            )
          : or(
              ilike(products.name, pattern),
              ilike(products.category, pattern),
            );

      if (searchClause) {
        conditions.push(searchClause);
      }
    }

    const whereClause = and(...conditions);

    const [{ total }] = await this.db
      .select({ total: count() })
      .from(products)
      .where(whereClause);

    const productRows = await this.db
      .select()
      .from(products)
      .where(whereClause)
      .orderBy(desc(products.createdAt))
      .limit(query.limit)
      .offset(query.offset);

    const productIds = productRows.map((p) => p.id);
    const variantRows =
      productIds.length > 0
        ? await this.db
            .select()
            .from(productVariants)
            .where(
              and(
                eq(productVariants.workspaceId, workspaceId),
                inArray(productVariants.productId, productIds),
              ),
            )
            .orderBy(asc(productVariants.sku))
        : [];

    const variantsByProduct = new Map<string, VariantRow[]>();
    for (const v of variantRows) {
      const bucket = variantsByProduct.get(v.productId) ?? [];
      bucket.push(v);
      variantsByProduct.set(v.productId, bucket);
    }

    return {
      items: productRows.map((p) => ({
        ...p,
        variants: (variantsByProduct.get(p.id) ?? []).map((v) =>
          sanitizeVariantForRole(v, roleOrPermissions),
        ),
      })),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  async getProductById(
    workspaceId: string,
    productId: string,
    roleOrPermissions: RoleOrPermissions,
  ) {
    assertValidUuid(productId, "productId");

    const [product] = await this.db
      .select()
      .from(products)
      .where(
        and(eq(products.id, productId), eq(products.workspaceId, workspaceId)),
      )
      .limit(1);

    if (!product) {
      throw new NotFoundException("Product not found in this workspace");
    }

    const variants = await this.db
      .select()
      .from(productVariants)
      .where(
        and(
          eq(productVariants.workspaceId, workspaceId),
          eq(productVariants.productId, product.id),
        ),
      )
      .orderBy(asc(productVariants.sku));

    return {
      ...product,
      variants: variants.map((v) =>
        sanitizeVariantForRole(v, roleOrPermissions),
      ),
    };
  }

  async updateProduct(
    workspaceId: string,
    productId: string,
    input: UpdateProductInput,
  ) {
    assertValidUuid(productId, "productId");

    const [updated] = await this.db
      .update(products)
      .set({
        ...input,
        updatedAt: new Date(),
      })
      .where(
        and(eq(products.id, productId), eq(products.workspaceId, workspaceId)),
      )
      .returning();

    if (!updated) {
      throw new NotFoundException("Product not found in this workspace");
    }
    return updated;
  }

  async addVariantToProduct(
    workspaceId: string,
    productId: string,
    userId: string,
    roleOrPermissions: RoleOrPermissions,
    input: CreateVariantInput,
  ) {
    assertValidUuid(productId, "productId");

    return this.db.transaction(async (tx) => {
      const [product] = await tx
        .select({ id: products.id })
        .from(products)
        .where(
          and(
            eq(products.id, productId),
            eq(products.workspaceId, workspaceId),
          ),
        )
        .limit(1);

      if (!product) {
        throw new NotFoundException("Product not found in this workspace");
      }

      const created = await this.insertVariantWithOpeningStockInTx(tx, {
        workspaceId,
        productId,
        userId,
        roleOrPermissions,
        input,
      });

      return sanitizeVariantForRole(created, roleOrPermissions);
    });
  }

  async updateVariant(
    workspaceId: string,
    variantId: string,
    roleOrPermissions: RoleOrPermissions,
    input: UpdateVariantInput,
  ) {
    assertValidUuid(variantId, "variantId");

    const canWriteMargins = hasPermission(
      resolvePermissionList(roleOrPermissions),
      "margins:write",
    );
    if (!canWriteMargins && input.costPriceMinor !== undefined) {
      throw new ForbiddenException(
        "Missing permission 'margins:write' to modify unit cost prices (profit margin fields)",
      );
    }

    return this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(productVariants)
        .where(
          and(
            eq(productVariants.id, variantId),
            eq(productVariants.workspaceId, workspaceId),
          ),
        )
        .limit(1);

      if (!existing) {
        throw new NotFoundException(
          "Product variant not found in this workspace",
        );
      }

      if (input.sku && input.sku !== existing.sku) {
        const [duplicate] = await tx
          .select({ id: productVariants.id })
          .from(productVariants)
          .where(
            and(
              eq(productVariants.workspaceId, workspaceId),
              eq(productVariants.sku, input.sku),
            ),
          )
          .limit(1);

        if (duplicate) {
          throw new ConflictException(
            `SKU "${input.sku}" already exists in this workspace`,
          );
        }
      }

      const [updated] = await tx
        .update(productVariants)
        .set({
          ...input,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(productVariants.id, variantId),
            eq(productVariants.workspaceId, workspaceId),
          ),
        )
        .returning();

      return sanitizeVariantForRole(updated, roleOrPermissions);
    });
  }

  async listLowStockVariants(
    workspaceId: string,
    roleOrPermissions: RoleOrPermissions,
  ) {
    const rows = await this.db
      .select({
        variant: productVariants,
        productName: products.name,
        category: products.category,
      })
      .from(productVariants)
      .innerJoin(products, eq(productVariants.productId, products.id))
      .where(
        and(
          eq(productVariants.workspaceId, workspaceId),
          eq(products.isActive, true),
          lte(productVariants.currentStock, productVariants.lowStockThreshold),
        ),
      )
      .orderBy(
        asc(
          sql`${productVariants.currentStock} - ${productVariants.lowStockThreshold}`,
        ),
        asc(productVariants.sku),
      );

    return rows.map((row) => ({
      ...sanitizeVariantForRole(row.variant, roleOrPermissions),
      productName: row.productName,
      category: row.category,
    }));
  }

  // -------------------------------------------------------------------------
  // Bulk CSV Import & Export
  // -------------------------------------------------------------------------

  async importCatalogCsv(
    workspaceId: string,
    userId: string,
    roleOrPermissions: RoleOrPermissions,
    input: ImportCatalogCsvInput,
  ) {
    const canWriteMargins = hasPermission(
      resolvePermissionList(roleOrPermissions),
      "margins:write",
    );
    let parsed: ReturnType<typeof parseCsvRecords>;
    try {
      parsed = parseCsvRecords(input.csvText);
    } catch (err) {
      throw new BadRequestException(
        err instanceof Error ? err.message : "Failed to parse CSV",
      );
    }

    const requiredHeaders = ["product_name", "sku", "selling_price_minor"];
    const missingHeaders = requiredHeaders.filter(
      (h) => !parsed.headers.includes(h),
    );
    if (missingHeaders.length > 0) {
      throw new BadRequestException(
        `CSV is missing required column headers: ${missingHeaders.join(", ")}`,
      );
    }

    if (parsed.rows.length === 0) {
      throw new BadRequestException("CSV contains no data rows");
    }

    const errors: Array<{ rowNumber: number; sku: string; message: string }> =
      [];
    const normalizedRows: Array<{
      rowNumber: number;
      productName: string;
      category: string | null;
      description: string | null;
      variant: CreateVariantInput;
    }> = [];

    const seenCsvSkus = new Map<string, number>();

    for (const row of parsed.rows) {
      const v = row.values;
      const rawSku = (v.sku ?? "").trim().toUpperCase();
      const productName = (v.product_name ?? "").trim();

      if (productName.length < 2) {
        errors.push({
          rowNumber: row.rowNumber,
          sku: rawSku,
          message: "product_name must be at least 2 characters",
        });
        continue;
      }

      if (rawSku.length < 2 || rawSku.length > 64) {
        errors.push({
          rowNumber: row.rowNumber,
          sku: rawSku,
          message: "sku must be between 2 and 64 characters",
        });
        continue;
      }

      const firstSeenRow = seenCsvSkus.get(rawSku);
      if (firstSeenRow !== undefined) {
        errors.push({
          rowNumber: row.rowNumber,
          sku: rawSku,
          message: `Duplicate SKU "${rawSku}" in CSV (already appeared on row ${firstSeenRow})`,
        });
        continue;
      }
      seenCsvSkus.set(rawSku, row.rowNumber);

      const sellingPriceMinor = Number(v.selling_price_minor);
      if (!Number.isInteger(sellingPriceMinor) || sellingPriceMinor < 0) {
        errors.push({
          rowNumber: row.rowNumber,
          sku: rawSku,
          message: "selling_price_minor must be a non-negative integer",
        });
        continue;
      }

      const rawCost = (v.cost_price_minor ?? "").trim();
      const costPriceMinor = rawCost === "" ? 0 : Number(rawCost);
      if (!Number.isInteger(costPriceMinor) || costPriceMinor < 0) {
        errors.push({
          rowNumber: row.rowNumber,
          sku: rawSku,
          message: "cost_price_minor must be a non-negative integer",
        });
        continue;
      }

      if (!canWriteMargins && costPriceMinor > 0) {
        errors.push({
          rowNumber: row.rowNumber,
          sku: rawSku,
          message:
            "Missing permission 'margins:write' to import non-zero cost_price_minor values",
        });
        continue;
      }

      const rawThreshold = (v.low_stock_threshold ?? "").trim();
      const lowStockThreshold = rawThreshold === "" ? 5 : Number(rawThreshold);
      if (!Number.isInteger(lowStockThreshold) || lowStockThreshold < 0) {
        errors.push({
          rowNumber: row.rowNumber,
          sku: rawSku,
          message: "low_stock_threshold must be a non-negative integer",
        });
        continue;
      }

      const rawInitial = (v.initial_stock ?? "").trim();
      const initialStock = rawInitial === "" ? 0 : Number(rawInitial);
      if (!Number.isInteger(initialStock) || initialStock < 0) {
        errors.push({
          rowNumber: row.rowNumber,
          sku: rawSku,
          message: "initial_stock must be a non-negative integer",
        });
        continue;
      }

      // Collect any `attr_*` columns (e.g. attr_size, attr_color) into JSONB attributes
      const attributes: Record<string, string> = {};
      for (const [header, cellVal] of Object.entries(v)) {
        if (header.startsWith("attr_") && cellVal.trim() !== "") {
          const attrKey = header.slice("attr_".length);
          if (attrKey) {
            attributes[attrKey] = cellVal.trim();
          }
        }
      }

      normalizedRows.push({
        rowNumber: row.rowNumber,
        productName,
        category: v.category?.trim() || null,
        description: v.description?.trim() || null,
        variant: {
          sku: rawSku,
          attributes,
          costPriceMinor,
          sellingPriceMinor,
          lowStockThreshold,
          initialStock,
        },
      });
    }

    // Check against existing workspace SKUs in a single batched query
    const candidateSkus = normalizedRows.map((r) => r.variant.sku);
    if (candidateSkus.length > 0) {
      const existingVariants = await this.db
        .select({ sku: productVariants.sku })
        .from(productVariants)
        .where(
          and(
            eq(productVariants.workspaceId, workspaceId),
            inArray(productVariants.sku, candidateSkus),
          ),
        );

      const existingSet = new Set(existingVariants.map((e) => e.sku));
      for (const r of normalizedRows) {
        if (existingSet.has(r.variant.sku)) {
          errors.push({
            rowNumber: r.rowNumber,
            sku: r.variant.sku,
            message: `SKU "${r.variant.sku}" already exists in this workspace`,
          });
        }
      }
    }

    if (errors.length > 0) {
      if (input.dryRun) {
        return {
          dryRun: true,
          validRowsCount: Math.max(0, parsed.rows.length - errors.length),
          importedProductsCount: 0,
          importedVariantsCount: 0,
          errors,
        };
      }
      throw new BadRequestException({
        message: "CSV import aborted due to row validation errors",
        errors,
      });
    }

    // Group rows by case-insensitive product_name so variants of the same product share 1 product record
    const groupedProducts = new Map<
      string,
      {
        name: string;
        category: string | null;
        description: string | null;
        variants: CreateVariantInput[];
      }
    >();

    for (const r of normalizedRows) {
      const key = r.productName.toLowerCase();
      const existingGroup = groupedProducts.get(key);
      if (existingGroup) {
        existingGroup.variants.push(r.variant);
      } else {
        groupedProducts.set(key, {
          name: r.productName,
          category: r.category,
          description: r.description,
          variants: [r.variant],
        });
      }
    }

    if (input.dryRun) {
      return {
        dryRun: true,
        validRowsCount: normalizedRows.length,
        wouldCreateProductsCount: groupedProducts.size,
        wouldCreateVariantsCount: normalizedRows.length,
        errors: [],
      };
    }

    // All-or-nothing ACID import transaction
    return this.db.transaction(async (tx) => {
      let importedProductsCount = 0;
      let importedVariantsCount = 0;

      for (const group of groupedProducts.values()) {
        const [createdProduct] = await tx
          .insert(products)
          .values({
            workspaceId,
            name: group.name,
            category: group.category,
            description: group.description,
          })
          .returning();
        importedProductsCount++;

        for (const variantInput of group.variants) {
          await this.insertVariantWithOpeningStockInTx(tx, {
            workspaceId,
            productId: createdProduct.id,
            userId,
            roleOrPermissions,
            input: variantInput,
          });
          importedVariantsCount++;
        }
      }

      await tx.insert(activityLogs).values({
        workspaceId,
        actorUserId: userId,
        eventType: "CSV_IMPORT",
        summary: `Imported ${importedVariantsCount} SKU variants across ${importedProductsCount} products via CSV`,
        metadata: {
          importedProductsCount,
          importedVariantsCount,
        },
      });

      return {
        dryRun: false,
        importedProductsCount,
        importedVariantsCount,
        errors: [],
      };
    });
  }

  async exportCatalogCsv(
    workspaceId: string,
    roleOrPermissions: RoleOrPermissions,
  ): Promise<string> {
    const canReadMargins = hasPermission(
      resolvePermissionList(roleOrPermissions),
      "margins:read",
    );
    const rows = await this.db
      .select({
        productName: products.name,
        category: products.category,
        description: products.description,
        isActive: products.isActive,
        sku: productVariants.sku,
        attributes: productVariants.attributes,
        costPriceMinor: productVariants.costPriceMinor,
        sellingPriceMinor: productVariants.sellingPriceMinor,
        lowStockThreshold: productVariants.lowStockThreshold,
        currentStock: productVariants.currentStock,
      })
      .from(productVariants)
      .innerJoin(products, eq(productVariants.productId, products.id))
      .where(eq(productVariants.workspaceId, workspaceId))
      .orderBy(asc(products.name), asc(productVariants.sku));

    // Discover all attribute keys across workspace variants for clean attr_* columns
    const attrKeys = Array.from(
      new Set(rows.flatMap((r) => Object.keys(r.attributes ?? {}))),
    ).sort();

    const headers = [
      "product_name",
      "category",
      "description",
      "is_active",
      "sku",
      "cost_price_minor",
      "selling_price_minor",
      "low_stock_threshold",
      "current_stock",
      ...attrKeys.map((k) => `attr_${k}`),
    ];

    const csvRows = rows.map((r) => [
      r.productName,
      r.category ?? "",
      r.description ?? "",
      r.isActive,
      r.sku,
      canReadMargins ? r.costPriceMinor : "",
      r.sellingPriceMinor,
      r.lowStockThreshold,
      r.currentStock,
      ...attrKeys.map((k) => r.attributes?.[k] ?? ""),
    ]);

    return stringifyCsv(headers, csvRows);
  }
}
