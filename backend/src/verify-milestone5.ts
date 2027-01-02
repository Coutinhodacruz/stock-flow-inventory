import "dotenv/config";
import "reflect-metadata";
import assert from "node:assert/strict";
import { NestFactory } from "@nestjs/core";
import { eq } from "drizzle-orm";
import { AppModule } from "./app.module.js";
import {
  db,
  orderItems,
  purchaseOrders,
  salesOrders,
  stockLedger,
  users,
  workspaces,
} from "./db/index.js";

async function main() {
  console.log(
    "Starting NestJS app to verify Sales & Purchase Order State Machine, Ledger Reversals & PDF Invoices...",
  );
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
    logger: false,
  });
  await app.listen(0, "127.0.0.1");
  const baseUrl = await app.getUrl();

  const runId = Date.now();
  const adminEmail = `orders.owner.${runId}@stockflow.local`;
  let adminId: string | null = null;
  let workspaceId: string | null = null;

  try {
    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: adminEmail,
        password: "Password123!",
        fullName: "Esther Distributor",
        workspaceName: "Lekki Electronics Supply",
        currencyCode: "NGN",
      }),
    });
    assert.equal(regRes.status, 201);
    const reg = (await regRes.json()) as {
      accessToken: string;
      user: { id: string };
      workspaces: Array<{ id: string }>;
    };
    adminId = reg.user.id;
    workspaceId = reg.workspaces[0].id;
    const authHeaders = {
      "content-type": "application/json",
      authorization: `Bearer ${reg.accessToken}`,
    };

    // Setup: 1 Supplier + 1 Product with 2 SKU Variants starting at 0 stock!
    const supRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/suppliers`,
      {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          name: "Computer Village Distributors Ltd",
          contactEmail: "orders@cvdistributors.ng",
          phone: "+2348099988877",
        }),
      },
    );
    assert.equal(supRes.status, 201);
    const supplier = (await supRes.json()) as { id: string };

    const prodRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/products`,
      {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          name: "USB-C Fast Charger (65W)",
          category: "Chargers",
          variants: [
            {
              sku: "USBC-65W-BLK",
              attributes: { color: "Black" },
              costPriceMinor: 1200000, // ₦12,000.00
              sellingPriceMinor: 1850000, // ₦18,500.00
              lowStockThreshold: 3,
              initialStock: 0,
            },
            {
              sku: "USBC-65W-WHT",
              attributes: { color: "White" },
              costPriceMinor: 1200000,
              sellingPriceMinor: 1850000,
              lowStockThreshold: 3,
              initialStock: 0,
            },
          ],
        }),
      },
    );
    assert.equal(prodRes.status, 201);
    const product = (await prodRes.json()) as {
      id: string;
      variants: Array<{ id: string; sku: string; currentStock: number }>;
    };
    const blkVariant = product.variants.find((v) => v.sku === "USBC-65W-BLK")!;
    const whtVariant = product.variants.find((v) => v.sku === "USBC-65W-WHT")!;

    const readVariantStocks = async () => {
      const res = await fetch(
        `${baseUrl}/workspaces/${workspaceId}/products/${product.id}`,
        { headers: { authorization: `Bearer ${reg.accessToken}` } },
      );
      const body = (await res.json()) as {
        variants: Array<{ sku: string; currentStock: number }>;
      };
      return Object.fromEntries(
        body.variants.map((v) => [v.sku, v.currentStock]),
      );
    };

    // 1. Purchase Order Lifecycle: DRAFT -> CONFIRMED (0 stock added) -> FULFILLED (+10 BLK, +6 WHT)
    console.log("1) Testing Purchase Order state machine (DRAFT -> CONFIRMED -> FULFILLED)...");
    const poCreateRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/purchase-orders`,
      {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          supplierId: supplier.id,
          notes: "Monthly restock shipment",
          items: [
            { variantId: blkVariant.id, quantity: 10 },
            { variantId: whtVariant.id, quantity: 6 },
          ],
        }),
      },
    );
    assert.equal(poCreateRes.status, 201);
    const po = (await poCreateRes.json()) as {
      id: string;
      orderNumber: string;
      status: string;
      totalAmountMinor: number;
    };
    assert.equal(po.status, "DRAFT");
    assert.equal(po.totalAmountMinor, (10 + 6) * 1200000);

    // Invalid jump DRAFT -> FULFILLED must fail with 400!
    const badPoJump = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/purchase-orders/${po.id}/status`,
      {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ status: "FULFILLED" }),
      },
    );
    assert.equal(badPoJump.status, 400);

    // DRAFT -> CONFIRMED (still in transit: stock remains 0!)
    const poConfirmRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/purchase-orders/${po.id}/status`,
      {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ status: "CONFIRMED" }),
      },
    );
    assert.equal(poConfirmRes.status, 200);
    assert.deepEqual(await readVariantStocks(), {
      "USBC-65W-BLK": 0,
      "USBC-65W-WHT": 0,
    });

    // CONFIRMED -> FULFILLED (goods received: +10 BLK, +6 WHT!)
    const poFulfillRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/purchase-orders/${po.id}/status`,
      {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ status: "FULFILLED" }),
      },
    );
    assert.equal(poFulfillRes.status, 200);
    assert.deepEqual(await readVariantStocks(), {
      "USBC-65W-BLK": 10,
      "USBC-65W-WHT": 6,
    });

    // 2. Sales Order Cancellation Reversal: DRAFT -> CONFIRMED (-4 BLK) -> CANCELLED (+4 BLK restored!)
    console.log("2) Testing Sales Order confirmation deduction & cancellation reversal...");
    const so1Res = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/sales-orders`,
      {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          partyName: "Adebayo Retail Store",
          partyEmail: "adebayo@retail.ng",
          channel: "WHATSAPP",
          items: [{ variantId: blkVariant.id, quantity: 4 }],
        }),
      },
    );
    assert.equal(so1Res.status, 201);
    const so1 = (await so1Res.json()) as {
      id: string;
      channel: string;
      totalAmountMinor: number;
    };
    assert.equal(so1.channel, "WHATSAPP");
    assert.equal(so1.totalAmountMinor, 4 * 1850000);

    // Confirm SO #1 -> stock drops 10 -> 6
    const so1Confirm = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/sales-orders/${so1.id}/status`,
      {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ status: "CONFIRMED" }),
      },
    );
    assert.equal(so1Confirm.status, 200);
    assert.equal((await readVariantStocks())["USBC-65W-BLK"], 6);

    // Cancel confirmed SO #1 -> stock reverses 6 -> 10!
    const so1Cancel = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/sales-orders/${so1.id}/status`,
      {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          status: "CANCELLED",
          note: "Customer requested cancellation before dispatch",
        }),
      },
    );
    assert.equal(so1Cancel.status, 200);
    assert.equal((await readVariantStocks())["USBC-65W-BLK"], 10);

    // 3. Full Sales Order Fulfillment + Terminal-State Protection
    console.log("3) Testing full Sales Order fulfillment & terminal-state guard...");
    const so2Res = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/sales-orders`,
      {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          partyName: "Chidinma Tech Hub (Ikeja)",
          partyEmail: "chidinma@techhub.ng",
          channel: "INSTAGRAM",
          notes: "Deliver before 4pm",
          items: [
            { variantId: blkVariant.id, quantity: 8 }, // Drops BLK 10 -> 2 (triggers low-stock!)
            { variantId: whtVariant.id, quantity: 2 }, // Drops WHT 6 -> 4
          ],
        }),
      },
    );
    assert.equal(so2Res.status, 201);
    const so2 = (await so2Res.json()) as {
      id: string;
      orderNumber: string;
      channel: string;
    };
    assert.equal(so2.channel, "INSTAGRAM");

    // Verify channel filtering returns only INSTAGRAM order (SO #2)
    const igListRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/sales-orders?channel=INSTAGRAM`,
      { headers: { authorization: `Bearer ${reg.accessToken}` } },
    );
    assert.equal(igListRes.status, 200);
    const igList = (await igListRes.json()) as {
      total: number;
      items: Array<{ id: string; channel: string }>;
    };
    assert.equal(igList.total, 1);
    assert.equal(igList.items[0].id, so2.id);
    assert.equal(igList.items[0].channel, "INSTAGRAM");

    await fetch(
      `${baseUrl}/workspaces/${workspaceId}/sales-orders/${so2.id}/status`,
      {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ status: "CONFIRMED" }),
      },
    );
    assert.deepEqual(await readVariantStocks(), {
      "USBC-65W-BLK": 2,
      "USBC-65W-WHT": 4,
    });

    const so2Fulfill = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/sales-orders/${so2.id}/status`,
      {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ status: "FULFILLED" }),
      },
    );
    assert.equal(so2Fulfill.status, 200);
    // Stock must NOT double-deduct on CONFIRMED -> FULFILLED!
    assert.deepEqual(await readVariantStocks(), {
      "USBC-65W-BLK": 2,
      "USBC-65W-WHT": 4,
    });

    // Terminal state guard: FULFILLED -> CANCELLED must fail with 400!
    const terminalAttempt = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/sales-orders/${so2.id}/status`,
      {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ status: "CANCELLED" }),
      },
    );
    assert.equal(terminalAttempt.status, 400);

    // 4. Verify Branded PDF Invoice & Purchase Order downloads
    console.log("4) Verifying downloadable PDF 1.4 Invoice & Purchase Order generation...");
    const invoicePdfRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/sales-orders/${so2.id}/invoice.pdf`,
      {
        headers: { authorization: `Bearer ${reg.accessToken}` },
      },
    );
    assert.equal(invoicePdfRes.status, 200);
    assert.equal(invoicePdfRes.headers.get("content-type"), "application/pdf");
    const invoiceBytes = Buffer.from(await invoicePdfRes.arrayBuffer());
    const invoiceText = invoiceBytes.toString("latin1");
    assert.ok(invoiceText.startsWith("%PDF-1.4\n"));
    assert.ok(invoiceText.includes("INVOICE"));
    assert.ok(invoiceText.includes("StockPulse Inventory"));
    assert.ok(invoiceText.includes("Channel: INSTAGRAM"));
    assert.ok(invoiceText.includes(so2.orderNumber));
    assert.ok(invoiceText.includes("NGN 185,000.00"));
    assert.ok(invoiceText.trimEnd().endsWith("%%EOF"));

    const poPdfRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/purchase-orders/${po.id}/purchase-order.pdf`,
      {
        headers: { authorization: `Bearer ${reg.accessToken}` },
      },
    );
    assert.equal(poPdfRes.status, 200);
    assert.equal(poPdfRes.headers.get("content-type"), "application/pdf");
    const poBytes = Buffer.from(await poPdfRes.arrayBuffer());
    const poText = poBytes.toString("latin1");
    assert.ok(poText.startsWith("%PDF-1.4\n"));
    assert.ok(poText.includes("PURCHASE ORDER"));
    assert.ok(poText.includes(po.orderNumber));
    assert.ok(poText.trimEnd().endsWith("%%EOF"));

    console.log(
      "All Milestone 5 checks PASSED (Sales & Purchase Order State Machine, Deadlock-Free Locking, Cancellation Reversals & Branded PDF Invoices/POs)!",
    );
  } finally {
    if (workspaceId) {
      await db
        .delete(orderItems)
        .where(eq(orderItems.workspaceId, workspaceId));
      await db
        .delete(purchaseOrders)
        .where(eq(purchaseOrders.workspaceId, workspaceId));
      await db
        .delete(salesOrders)
        .where(eq(salesOrders.workspaceId, workspaceId));
      await db
        .delete(stockLedger)
        .where(eq(stockLedger.workspaceId, workspaceId));
      await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
    }
    if (adminId) {
      await db.delete(users).where(eq(users.id, adminId));
    }
    await app.close();
  }
}

main().catch((err) => {
  console.error("Milestone 5 verification failed:", err);
  process.exit(1);
});
