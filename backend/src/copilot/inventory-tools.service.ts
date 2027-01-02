import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, gte, ilike, lte, or, sql } from "drizzle-orm";
import type { WorkspaceRole } from "../auth/auth.types.js";
import { sanitizeVariantForRole } from "../catalog/catalog.service.js";
import { DRIZZLE_DB } from "../db/db.module.js";
import {
  products,
  productVariants,
  stockLedger,
  type Database,
} from "../db/index.js";

import {
  hasPermission,
  resolvePermissionList,
  type Permission,
} from "../workspaces/permissions.js";

type RoleOrPermissions = WorkspaceRole | ReadonlyArray<Permission>;

export interface StockoutForecastItem {
  variantId: string;
  sku: string;
  productName: string;
  currentStock: number;
  lowStockThreshold: number;
  soldInLookback: number;
  dailySalesVelocity: number;
  estimatedDaysRemaining: number | null;
  willRunOutWithinHorizon: boolean;
  recommendedReorderQty: number;
}

@Injectable()
export class InventoryToolsService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: Database) {}

  /**
   * Read-only SQL tool #1: Forecasts which SKUs will run out within `horizonDays` (default 14d)
   * based on recent `OUT` movements in `stock_ledger` over `lookbackDays` (default 30d).
   */
  async forecastStockouts(
    workspaceId: string,
    horizonDays = 14,
    lookbackDays = 30,
  ): Promise<StockoutForecastItem[]> {
    const since = new Date(Date.now() - lookbackDays * 86_400_000);

    const salesAgg = await this.db
      .select({
        variantId: stockLedger.variantId,
        totalOut: sql<number>`COALESCE(SUM(ABS(${stockLedger.quantityDelta})), 0)::int`,
        earliestOutAt: sql<Date | null>`MIN(${stockLedger.createdAt})`,
      })
      .from(stockLedger)
      .where(
        and(
          eq(stockLedger.workspaceId, workspaceId),
          eq(stockLedger.movementType, "OUT"),
          gte(stockLedger.createdAt, since),
        ),
      )
      .groupBy(stockLedger.variantId);

    const aggByVariant = new Map(salesAgg.map((row) => [row.variantId, row]));

    const activeVariants = await this.db
      .select({
        variant: productVariants,
        productName: products.name,
      })
      .from(productVariants)
      .innerJoin(products, eq(productVariants.productId, products.id))
      .where(
        and(
          eq(productVariants.workspaceId, workspaceId),
          eq(products.isActive, true),
        ),
      )
      .orderBy(asc(productVariants.sku));

    const nowMs = Date.now();
    const forecasts: StockoutForecastItem[] = [];

    for (const row of activeVariants) {
      const agg = aggByVariant.get(row.variant.id);
      const soldInLookback = agg?.totalOut ?? 0;

      // Measure velocity across the active sales window (1..lookbackDays) so newly onboarded
      // shops and demo workspaces get accurate velocity immediately without dividing 1 day by 30.
      let effectiveDays = lookbackDays;
      if (agg?.earliestOutAt) {
        const earliestMs = new Date(agg.earliestOutAt).getTime();
        const elapsedDays = Math.ceil((nowMs - earliestMs) / 86_400_000);
        effectiveDays = Math.min(lookbackDays, Math.max(1, elapsedDays));
      }

      const dailySalesVelocity =
        soldInLookback > 0
          ? Number((soldInLookback / effectiveDays).toFixed(2))
          : 0;

      const estimatedDaysRemaining =
        dailySalesVelocity > 0
          ? Number((row.variant.currentStock / dailySalesVelocity).toFixed(1))
          : null;

      const willRunOutWithinHorizon =
        row.variant.currentStock === 0 ||
        (estimatedDaysRemaining !== null &&
          estimatedDaysRemaining <= horizonDays);

      const targetCoverUnits = Math.ceil(dailySalesVelocity * horizonDays);
      const recommendedReorderQty = Math.max(
        0,
        Math.max(targetCoverUnits, row.variant.lowStockThreshold * 2) -
          row.variant.currentStock,
      );

      if (
        willRunOutWithinHorizon ||
        row.variant.currentStock <= row.variant.lowStockThreshold
      ) {
        forecasts.push({
          variantId: row.variant.id,
          sku: row.variant.sku,
          productName: row.productName,
          currentStock: row.variant.currentStock,
          lowStockThreshold: row.variant.lowStockThreshold,
          soldInLookback,
          dailySalesVelocity,
          estimatedDaysRemaining,
          willRunOutWithinHorizon,
          recommendedReorderQty,
        });
      }
    }

    // Sort most urgent stockout risks first
    return forecasts.sort((a, b) => {
      const daysA = a.estimatedDaysRemaining ?? Number.POSITIVE_INFINITY;
      const daysB = b.estimatedDaysRemaining ?? Number.POSITIVE_INFINITY;
      if (daysA !== daysB) return daysA - daysB;
      return a.currentStock - b.currentStock;
    });
  }

  /**
   * Read-only SQL tool #2: Workspace-wide inventory health snapshot.
   * Respects Profit-Margin RBAC: cost valuation is ONLY computed for callers holding `margins:read`.
   */
  async getWorkspaceSnapshot(
    workspaceId: string,
    roleOrPermissions: RoleOrPermissions,
  ) {
    const canReadMargins = hasPermission(
      resolvePermissionList(roleOrPermissions),
      "margins:read",
    );
    const [totals] = await this.db
      .select({
        activeProductsCount: sql<number>`COUNT(DISTINCT ${products.id})::int`,
        variantsCount: sql<number>`COUNT(${productVariants.id})::int`,
        totalUnitsInStock: sql<number>`COALESCE(SUM(${productVariants.currentStock}), 0)::int`,
        lowStockVariantsCount: sql<number>`COALESCE(SUM(CASE WHEN ${productVariants.currentStock} <= ${productVariants.lowStockThreshold} THEN 1 ELSE 0 END), 0)::int`,
        retailStockValueMinor: sql<number>`COALESCE(SUM(${productVariants.currentStock} * ${productVariants.sellingPriceMinor}), 0)::bigint`,
        costStockValueMinor: sql<number>`COALESCE(SUM(${productVariants.currentStock} * ${productVariants.costPriceMinor}), 0)::bigint`,
      })
      .from(products)
      .leftJoin(productVariants, eq(productVariants.productId, products.id))
      .where(
        and(eq(products.workspaceId, workspaceId), eq(products.isActive, true)),
      );

    return {
      activeProductsCount: Number(totals?.activeProductsCount ?? 0),
      variantsCount: Number(totals?.variantsCount ?? 0),
      totalUnitsInStock: Number(totals?.totalUnitsInStock ?? 0),
      lowStockVariantsCount: Number(totals?.lowStockVariantsCount ?? 0),
      retailStockValueMinor: Number(totals?.retailStockValueMinor ?? 0),
      costStockValueMinor: canReadMargins
        ? Number(totals?.costStockValueMinor ?? 0)
        : null,
    };
  }

  /**
   * Read-only SQL tool #3: Matches specific SKUs or product names mentioned in the user's question.
   * Applies `sanitizeVariantForRole` so non-ADMIN staff never see `costPriceMinor` via AI responses.
   */
  async findRelevantSkus(
    workspaceId: string,
    roleOrPermissions: RoleOrPermissions,
    question: string,
  ) {
    const keywords = Array.from(
      new Set(
        question
          .split(/[^A-Za-z0-9-]+/)
          .map((w) => w.trim())
          .filter((w) => w.length >= 3),
      ),
    ).slice(0, 6);

    if (keywords.length === 0) {
      const fallback = await this.db
        .select({
          variant: productVariants,
          productName: products.name,
        })
        .from(productVariants)
        .innerJoin(products, eq(productVariants.productId, products.id))
        .where(
          and(
            eq(productVariants.workspaceId, workspaceId),
            lte(
              productVariants.currentStock,
              productVariants.lowStockThreshold,
            ),
          ),
        )
        .limit(8);

      return fallback.map((r) => ({
        productName: r.productName,
        ...sanitizeVariantForRole(r.variant, roleOrPermissions),
      }));
    }

    const likeClauses = keywords.flatMap((kw) => [
      ilike(productVariants.sku, `%${kw}%`),
      ilike(products.name, `%${kw}%`),
      ilike(products.category, `%${kw}%`),
    ]);

    const rows = await this.db
      .select({
        variant: productVariants,
        productName: products.name,
      })
      .from(productVariants)
      .innerJoin(products, eq(productVariants.productId, products.id))
      .where(
        and(
          eq(productVariants.workspaceId, workspaceId),
          eq(products.isActive, true),
          or(...likeClauses),
        ),
      )
      .limit(10);

    return rows.map((r) => ({
      productName: r.productName,
      ...sanitizeVariantForRole(r.variant, roleOrPermissions),
    }));
  }
}
