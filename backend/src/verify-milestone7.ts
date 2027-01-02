import "dotenv/config";
import "reflect-metadata";
import assert from "node:assert/strict";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module.js";

async function main() {
  console.log(
    "Starting NestJS app to verify 1-Click Live Demo Seeding, Role Persona Switching & Dashboard KPI Aggregation...",
  );
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
    logger: false,
  });
  await app.listen(0, "127.0.0.1");
  const baseUrl = await app.getUrl();

  try {
    // 1. Zero-body 1-click POST /auth/demo -> auto-seeds "Lagos MegaMart & Tech Hub" as ADMIN
    console.log("1) Testing zero-friction POST /auth/demo (auto-seed + ADMIN persona)...");
    const adminDemoRes = await fetch(`${baseUrl}/auth/demo`, {
      method: "POST",
    });
    assert.equal(adminDemoRes.status, 200);
    const adminDemo = (await adminDemoRes.json()) as {
      isDemo: boolean;
      activeDemoRole: string;
      demoWorkspaceId: string;
      accessToken: string;
    };
    assert.equal(adminDemo.isDemo, true);
    assert.equal(adminDemo.activeDemoRole, "ADMIN");

    const wsId = adminDemo.demoWorkspaceId;

    // 2. Verify single-trip Dashboard KPI endpoint for ADMIN (includes cost & gross profit valuation)
    console.log("2) Verifying single-trip Dashboard KPI endpoint & Profit-Margin RBAC...");
    const adminDashRes = await fetch(`${baseUrl}/workspaces/${wsId}/dashboard`, {
      headers: { authorization: `Bearer ${adminDemo.accessToken}` },
    });
    assert.equal(adminDashRes.status, 200);
    const adminDash = (await adminDashRes.json()) as {
      inventory: {
        activeProductsCount: number;
        variantsCount: number;
        totalUnitsInStock: number;
        lowStockVariantsCount: number;
        retailStockValueMinor: number;
        costStockValueMinor: number | null;
        potentialGrossProfitMinor: number | null;
      };
      orders: {
        sales: { fulfilledCount: number; confirmedCount: number };
        salesByChannel: Array<{
          channel: string;
          orderCount: number;
          revenueMinor: number;
        }>;
        purchases: { fulfilledCount: number };
      };
      lowStockAlerts: unknown[];
      stockoutRisks14d: unknown[];
      recentActivity: unknown[];
    };

    assert.equal(adminDash.inventory.activeProductsCount, 3);
    assert.equal(adminDash.inventory.variantsCount, 5);
    assert.ok(adminDash.inventory.costStockValueMinor !== null);
    assert.ok(
      adminDash.inventory.potentialGrossProfitMinor !== null &&
        adminDash.inventory.potentialGrossProfitMinor > 0,
    );
    assert.equal(adminDash.orders.sales.fulfilledCount, 1);
    assert.equal(adminDash.orders.sales.confirmedCount, 1);
    assert.ok(Array.isArray(adminDash.orders.salesByChannel));
    assert.equal(adminDash.orders.purchases.fulfilledCount, 1);
    assert.ok(adminDash.lowStockAlerts.length >= 2);
    assert.ok(adminDash.stockoutRisks14d.length >= 1);
    assert.ok(adminDash.recentActivity.length >= 5);

    // 3. Switch Demo Persona to VIEWER -> idempotent (no duplicate products!) + cost/profit masked to NULL!
    console.log("3) Testing idempotent VIEWER demo persona login & cost/margin masking...");
    const viewerDemoRes = await fetch(`${baseUrl}/auth/demo`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "VIEWER" }),
    });
    assert.equal(viewerDemoRes.status, 200);
    const viewerDemo = (await viewerDemoRes.json()) as {
      activeDemoRole: string;
      demoWorkspaceId: string;
      accessToken: string;
    };
    assert.equal(viewerDemo.activeDemoRole, "VIEWER");
    assert.equal(viewerDemo.demoWorkspaceId, wsId);

    const viewerDashRes = await fetch(`${baseUrl}/workspaces/${wsId}/dashboard`, {
      headers: { authorization: `Bearer ${viewerDemo.accessToken}` },
    });
    assert.equal(viewerDashRes.status, 200);
    const viewerDash = (await viewerDashRes.json()) as {
      inventory: {
        variantsCount: number;
        costStockValueMinor: number | null;
        potentialGrossProfitMinor: number | null;
      };
    };
    assert.equal(viewerDash.inventory.variantsCount, 5);
    assert.equal(viewerDash.inventory.costStockValueMinor, null);
    assert.equal(viewerDash.inventory.potentialGrossProfitMinor, null);

    // 4. Verify Demo Workspace AI Co-Pilot answers immediately against pre-seeded supplier PDFs
    console.log("4) Verifying pre-seeded AI Co-Pilot Q&A on Live Demo workspace...");
    const copilotRes = await fetch(`${baseUrl}/workspaces/${wsId}/copilot/chat`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${adminDemo.accessToken}`,
      },
      body: JSON.stringify({
        question:
          "Which SKUs are running low and what is Computer Village's MOQ for USBC-65W-BLK?",
      }),
    });
    assert.equal(copilotRes.status, 200);
    const copilotBody = (await copilotRes.json()) as {
      citations: Array<{ fileName: string }>;
    };
    assert.ok(
      copilotBody.citations.some((c) =>
        c.fileName.includes("computer-village-q1-2027-pricelist.pdf"),
      ),
    );

    console.log(
      "All Milestone 7 checks PASSED (1-Click Live Demo Seeding, Role Persona Preview, Single-Trip Dashboard KPIs, Production Assets)!\n(Note: Left the 'Lagos MegaMart & Tech Hub' demo workspace seeded in Postgres so you can inspect it in Drizzle Studio or connect the frontend right away!)",
    );
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error("Milestone 7 verification failed:", err);
  process.exit(1);
});
