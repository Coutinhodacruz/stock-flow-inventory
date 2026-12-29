import "dotenv/config";
import "reflect-metadata";
import assert from "node:assert/strict";
import { NestFactory } from "@nestjs/core";
import { eq } from "drizzle-orm";
import { AppModule } from "./app.module.js";
import { db, stockLedger, users, workspaces } from "./db/index.js";

async function main() {
  console.log(
    "Starting NestJS app to verify Catalog CRUD, Profit-Margin RBAC, Concurrency Locking & Keyset Pagination...",
  );
  const app = await NestFactory.create(AppModule, { logger: false });
  await app.listen(0, "127.0.0.1");
  const baseUrl = await app.getUrl();

  const runId = Date.now();
  const adminEmail = `owner.${runId}@stockflow.local`;
  const viewerEmail = `staff.${runId}@stockflow.local`;

  let adminId: string | null = null;
  let viewerId: string | null = null;
  let workspaceId: string | null = null;

  try {
    // 1. Register workspace ADMIN and a staff user, then invite staff as VIEWER
    const adminRegRes = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: adminEmail,
        password: "Password123!",
        fullName: "Esther Owner",
        workspaceName: "Ikorodu Fashion Hub",
        currencyCode: "NGN",
      }),
    });
    assert.equal(adminRegRes.status, 201);
    const adminReg = (await adminRegRes.json()) as {
      accessToken: string;
      user: { id: string };
      workspaces: Array<{ id: string }>;
    };
    adminId = adminReg.user.id;
    workspaceId = adminReg.workspaces[0].id;

    // Invite staff BEFORE they register to test pre-invite activation too!
    const inviteRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/members`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${adminReg.accessToken}`,
        },
        body: JSON.stringify({
          email: viewerEmail,
          fullName: "Shop Cashier",
          role: "VIEWER",
        }),
      },
    );
    assert.equal(inviteRes.status, 201);

    const viewerRegRes = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: viewerEmail,
        password: "Password123!",
        fullName: "Shop Cashier",
      }),
    });
    assert.equal(viewerRegRes.status, 201);
    const viewerReg = (await viewerRegRes.json()) as {
      accessToken: string;
      user: { id: string };
    };
    viewerId = viewerReg.user.id;

    // 2. Create a Supplier & Product with 1 SKU Variant (initialStock: 5, lowStockThreshold: 2)
    console.log("1) Verifying Supplier & Product/Variant creation + audited opening stock...");
    const supplierRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/suppliers`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${adminReg.accessToken}`,
        },
        body: JSON.stringify({
          name: "Balogun Textile Wholesale",
          contactEmail: "sales@baloguntextiles.ng",
          phone: "+2348012345678",
        }),
      },
    );
    assert.equal(supplierRes.status, 201);

    const productRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/products`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${adminReg.accessToken}`,
        },
        body: JSON.stringify({
          name: "Ankara Wrap Dress",
          category: "Dresses",
          variants: [
            {
              sku: "ankara-dress-m", // Auto-uppercased to ANKARA-DRESS-M
              attributes: { size: "M", pattern: "Gold Indigo" },
              costPriceMinor: 850000, // ₦8,500.00
              sellingPriceMinor: 1500000, // ₦15,000.00
              lowStockThreshold: 2,
              initialStock: 5,
            },
          ],
        }),
      },
    );
    assert.equal(productRes.status, 201);
    const createdProduct = (await productRes.json()) as {
      id: string;
      variants: Array<{
        id: string;
        sku: string;
        costPriceMinor: number | null;
        unitMarginMinor: number | null;
        currentStock: number;
      }>;
    };
    const variant = createdProduct.variants[0];
    assert.equal(variant.sku, "ANKARA-DRESS-M");
    assert.equal(variant.currentStock, 5);
    assert.equal(variant.costPriceMinor, 850000);
    assert.equal(variant.unitMarginMinor, 650000);

    // 3. Verify Profit-Margin RBAC Privacy: VIEWER sees sellingPriceMinor, but costPriceMinor & unitMarginMinor are NULL!
    console.log("2) Verifying Profit-Margin RBAC masking for non-ADMIN staff...");
    const viewerCatalogRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/products?search=ANKARA-DRESS`,
      {
        headers: { authorization: `Bearer ${viewerReg.accessToken}` },
      },
    );
    assert.equal(viewerCatalogRes.status, 200);
    const viewerCatalog = (await viewerCatalogRes.json()) as {
      total: number;
      items: Array<{
        variants: Array<{
          sellingPriceMinor: number;
          costPriceMinor: number | null;
          unitMarginMinor: number | null;
        }>;
      }>;
    };
    assert.equal(viewerCatalog.total, 1);
    assert.equal(viewerCatalog.items[0].variants[0].sellingPriceMinor, 1500000);
    assert.equal(viewerCatalog.items[0].variants[0].costPriceMinor, null);
    assert.equal(viewerCatalog.items[0].variants[0].unitMarginMinor, null);

    // 4. Concurrency Race-Condition Stress Test:
    // Fire 10 simultaneous STOCK_OUT (-1) requests against 5 items in stock!
    console.log(
      "3) Firing 10 concurrent STOCK_OUT (-1) requests against 5 available units (SELECT ... FOR UPDATE test)...",
    );
    const concurrentResponses = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        fetch(`${baseUrl}/workspaces/${workspaceId}/ledger/movements`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${adminReg.accessToken}`,
          },
          body: JSON.stringify({
            variantId: variant.id,
            movementType: "OUT",
            quantityDelta: -1,
            note: `Concurrent checkout #${idx + 1}`,
          }),
        }),
      ),
    );

    const succeeded = concurrentResponses.filter((r) => r.status === 201);
    const rejected = concurrentResponses.filter((r) => r.status === 400);

    assert.equal(
      succeeded.length,
      5,
      `Expected exactly 5 sales to succeed, got ${succeeded.length}`,
    );
    assert.equal(
      rejected.length,
      5,
      `Expected exactly 5 oversells to be rejected with 400, got ${rejected.length}`,
    );

    // 5. Verify Low-Stock Alert detection (currentStock is now 0 <= threshold 2)
    console.log("4) Verifying Low-Stock detection & Keyset Cursor Pagination...");
    const lowStockRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/variants/low-stock`,
      {
        headers: { authorization: `Bearer ${adminReg.accessToken}` },
      },
    );
    assert.equal(lowStockRes.status, 200);
    const lowStockItems = (await lowStockRes.json()) as Array<{
      id: string;
      currentStock: number;
      isLowStock: boolean;
    }>;
    assert.equal(lowStockItems.length, 1);
    assert.equal(lowStockItems[0].id, variant.id);
    assert.equal(lowStockItems[0].currentStock, 0);
    assert.equal(lowStockItems[0].isLowStock, true);

    // 6. Verify Keyset / Cursor Pagination across all 6 immutable ledger entries (1 opening IN + 5 OUTs)
    const page1Res = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/ledger?limit=4`,
      {
        headers: { authorization: `Bearer ${adminReg.accessToken}` },
      },
    );
    assert.equal(page1Res.status, 200);
    const page1 = (await page1Res.json()) as {
      items: Array<{ id: string; balanceAfter: number }>;
      hasMore: boolean;
      nextCursor: string | null;
    };
    assert.equal(page1.items.length, 4);
    assert.equal(page1.hasMore, true);
    assert.ok(page1.nextCursor);

    const page2Res = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/ledger?limit=4&cursor=${encodeURIComponent(page1.nextCursor)}`,
      {
        headers: { authorization: `Bearer ${adminReg.accessToken}` },
      },
    );
    assert.equal(page2Res.status, 200);
    const page2 = (await page2Res.json()) as {
      items: Array<{ id: string; balanceAfter: number }>;
      hasMore: boolean;
      nextCursor: string | null;
    };
    assert.equal(page2.items.length, 2);
    assert.equal(page2.hasMore, false);
    assert.equal(page2.nextCursor, null);

    const allLedgerItems = [...page1.items, ...page2.items];
    const uniqueIds = new Set(allLedgerItems.map((i) => i.id));
    assert.equal(uniqueIds.size, 6, "Expected 6 unique ledger entries across pages");
    assert.deepEqual(
      allLedgerItems.map((i) => i.balanceAfter),
      [0, 1, 2, 3, 4, 5],
      "Expected exact reverse-chronological balances [0, 1, 2, 3, 4, 5] with zero race-condition drift",
    );

    console.log(
      "All Milestone 3 checks PASSED (Catalog CRUD, Profit-Margin RBAC, 10-way Concurrency Row Locking, Low-Stock Alerts & Keyset Pagination)!",
    );
  } finally {
    // Note: stock_ledger.variant_id has ON DELETE RESTRICT to protect real audit trails!
    // In test cleanup, we explicitly clear test stock_ledger rows before deleting the test workspace.
    if (workspaceId) {
      await db
        .delete(stockLedger)
        .where(eq(stockLedger.workspaceId, workspaceId));
      await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
    }
    if (adminId) {
      await db.delete(users).where(eq(users.id, adminId));
    }
    if (viewerId) {
      await db.delete(users).where(eq(users.id, viewerId));
    }
    await app.close();
  }
}

main().catch((err) => {
  console.error("Milestone 3 verification failed:", err);
  process.exit(1);
});
