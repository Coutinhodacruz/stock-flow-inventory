import { Inject, Injectable } from "@nestjs/common";
import { and, asc, desc, eq, lte, ne, sql } from "drizzle-orm";
import type { WorkspaceRole } from "../auth/auth.types.js";
import { sanitizeVariantForRole } from "../catalog/catalog.service.js";
import { InventoryToolsService } from "../copilot/inventory-tools.service.js";
import { DRIZZLE_DB } from "../db/db.module.js";
import {
  activityLogs,
  products,
  productVariants,
  purchaseOrders,
  salesOrders,
  users,
  type Database,
} from "../db/index.js";

import {
  hasPermission,
  resolvePermissionList,
  type Permission,
} from "../workspaces/permissions.js";

type RoleOrPermissions = WorkspaceRole | ReadonlyArray<Permission>;

@Injectable()
export class DashboardService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database,
    @Inject(InventoryToolsService)
    private readonly inventoryTools: InventoryToolsService,
  ) {}

  async getWorkspaceDashboard(
    workspaceId: string,
    roleOrPermissions: RoleOrPermissions,
  ) {
    const canReadMargins = hasPermission(
      resolvePermissionList(roleOrPermissions),
      "margins:read",
    );
    const [
      snapshot,
      salesByStatusRows,
      salesByChannelRows,
      purchaseByStatusRows,
      lowStockRows,
      recentActivity,
      stockoutRisks,
    ] = await Promise.all([
      this.inventoryTools.getWorkspaceSnapshot(workspaceId, roleOrPermissions),
      this.db
        .select({
          status: salesOrders.status,
          count: sql<number>`COUNT(${salesOrders.id})::int`,
          totalMinor: sql<number>`COALESCE(SUM(${salesOrders.totalAmountMinor}), 0)::bigint`,
        })
        .from(salesOrders)
        .where(eq(salesOrders.workspaceId, workspaceId))
        .groupBy(salesOrders.status),
      this.db
        .select({
          channel: salesOrders.channel,
          count: sql<number>`COUNT(${salesOrders.id})::int`,
          totalMinor: sql<number>`COALESCE(SUM(${salesOrders.totalAmountMinor}), 0)::bigint`,
        })
        .from(salesOrders)
        .where(
          and(
            eq(salesOrders.workspaceId, workspaceId),
            ne(salesOrders.status, "CANCELLED"),
          ),
        )
        .groupBy(salesOrders.channel)
        .orderBy(desc(sql`COALESCE(SUM(${salesOrders.totalAmountMinor}), 0)`)),
      this.db
        .select({
          status: purchaseOrders.status,
          count: sql<number>`COUNT(${purchaseOrders.id})::int`,
          totalMinor: sql<number>`COALESCE(SUM(${purchaseOrders.totalAmountMinor}), 0)::bigint`,
        })
        .from(purchaseOrders)
        .where(eq(purchaseOrders.workspaceId, workspaceId))
        .groupBy(purchaseOrders.status),
      this.db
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
            lte(
              productVariants.currentStock,
              productVariants.lowStockThreshold,
            ),
          ),
        )
        .orderBy(
          asc(
            sql`${productVariants.currentStock} - ${productVariants.lowStockThreshold}`,
          ),
        )
        .limit(5),
      this.db
        .select({
          id: activityLogs.id,
          eventType: activityLogs.eventType,
          summary: activityLogs.summary,
          actorName: users.fullName,
          createdAt: activityLogs.createdAt,
        })
        .from(activityLogs)
        .leftJoin(users, eq(activityLogs.actorUserId, users.id))
        .where(eq(activityLogs.workspaceId, workspaceId))
        .orderBy(desc(activityLogs.createdAt))
        .limit(10),
      this.inventoryTools.forecastStockouts(workspaceId, 14),
    ]);

    const salesSummary = {
      draftCount: 0,
      confirmedCount: 0,
      fulfilledCount: 0,
      cancelledCount: 0,
      confirmedRevenueMinor: 0,
      fulfilledRevenueMinor: 0,
    };

    for (const row of salesByStatusRows) {
      const cnt = Number(row.count ?? 0);
      const amt = Number(row.totalMinor ?? 0);
      if (row.status === "DRAFT") salesSummary.draftCount = cnt;
      else if (row.status === "CONFIRMED") {
        salesSummary.confirmedCount = cnt;
        salesSummary.confirmedRevenueMinor = amt;
      } else if (row.status === "FULFILLED") {
        salesSummary.fulfilledCount = cnt;
        salesSummary.fulfilledRevenueMinor = amt;
      } else if (row.status === "CANCELLED") salesSummary.cancelledCount = cnt;
    }

    const purchaseSummary = {
      draftCount: 0,
      confirmedCount: 0,
      fulfilledCount: 0,
      cancelledCount: 0,
    };

    for (const row of purchaseByStatusRows) {
      const cnt = Number(row.count ?? 0);
      if (row.status === "DRAFT") purchaseSummary.draftCount = cnt;
      else if (row.status === "CONFIRMED") purchaseSummary.confirmedCount = cnt;
      else if (row.status === "FULFILLED") purchaseSummary.fulfilledCount = cnt;
      else if (row.status === "CANCELLED") purchaseSummary.cancelledCount = cnt;
    }

    return {
      inventory: {
        ...snapshot,
        potentialGrossProfitMinor:
          canReadMargins && snapshot.costStockValueMinor !== null
            ? snapshot.retailStockValueMinor - snapshot.costStockValueMinor
            : null,
      },
      orders: {
        sales: salesSummary,
        salesByChannel: salesByChannelRows.map((row) => ({
          channel: row.channel,
          orderCount: Number(row.count ?? 0),
          revenueMinor: Number(row.totalMinor ?? 0),
        })),
        purchases: purchaseSummary,
      },
      lowStockAlerts: lowStockRows.map((r) => ({
        productName: r.productName,
        ...sanitizeVariantForRole(r.variant, roleOrPermissions),
      })),
      stockoutRisks14d: stockoutRisks.slice(0, 5),
      recentActivity,
    };
  }
}
