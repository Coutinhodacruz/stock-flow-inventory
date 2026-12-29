import "dotenv/config";
import "reflect-metadata";
import assert from "node:assert/strict";
import { NestFactory } from "@nestjs/core";
import { eq } from "drizzle-orm";
import { AppModule } from "./app.module.js";
import { parseCsvRecords, stringifyCsv } from "./common/csv.util.js";
import { db, stockLedger, users, workspaces } from "./db/index.js";
import { computeWebhookSignature } from "./webhooks/webhooks.service.js";

async function main() {
  console.log("1) Verifying RFC 4180 CSV parser & OWASP formula-injection protection...");
  const csvSample = stringifyCsv(
    ["product_name", "notes", "delta"],
    [["=CMD|' /C calc'!A0", 'Cotton, "Premium" Grade', -5]],
  );
  assert.ok(
    csvSample.includes("'=CMD|"),
    "Expected leading '=' string cell to be neutralized with single-quote prefix",
  );
  assert.ok(
    csvSample.includes(",-5\r\n"),
    "Expected genuine negative numbers (-5) to remain numeric without quoting",
  );

  const reparsed = parseCsvRecords(
    'product_name,sku,selling_price_minor\r\n"Oxford Shirt, Slim",OX-SLIM-M,1200000\r\n',
  );
  assert.equal(reparsed.rows.length, 1);
  assert.equal(reparsed.rows[0].values.product_name, "Oxford Shirt, Slim");

  console.log("2) Starting NestJS app (rawBody: true) to test CSV Import/Export & POS Webhooks...");
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
    logger: false,
  });
  await app.listen(0, "127.0.0.1");
  const baseUrl = await app.getUrl();

  const runId = Date.now();
  const adminEmail = `csv.owner.${runId}@stockflow.local`;
  let adminId: string | null = null;
  let workspaceId: string | null = null;

  try {
    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: adminEmail,
        password: "Password123!",
        fullName: "Esther Admin",
        workspaceName: "Victoria Island Menswear",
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

    // 3. Dry-run CSV validation error report
    console.log("3) Testing CSV dry-run error reporting...");
    const badCsv = [
      "product_name,sku,selling_price_minor,initial_stock",
      "Oxford Shirt,OX-M,1800000,4",
      "Broken Item,BAD-SKU,-500,2",
    ].join("\n");

    const dryRunRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/catalog/csv/import`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${reg.accessToken}`,
        },
        body: JSON.stringify({ csvText: badCsv, dryRun: true }),
      },
    );
    assert.equal(dryRunRes.status, 200);
    const dryRunBody = (await dryRunRes.json()) as {
      dryRun: boolean;
      validRowsCount: number;
      errors: Array<{ rowNumber: number; sku: string }>;
    };
    assert.equal(dryRunBody.dryRun, true);
    assert.equal(dryRunBody.validRowsCount, 1);
    assert.equal(dryRunBody.errors.length, 1);
    assert.equal(dryRunBody.errors[0].rowNumber, 3);

    // 4. Real multi-variant CSV import (3 rows -> 2 grouped products, 3 variants + opening stock)
    console.log("4) Testing atomic multi-variant CSV batch import & CSV exports...");
    const validCsv = [
      "product_name,category,sku,cost_price_minor,selling_price_minor,low_stock_threshold,initial_stock,attr_size,attr_color",
      "Classic Oxford Shirt,Shirts,oxford-shirt-m,900000,1800000,2,4,M,White",
      "Classic Oxford Shirt,Shirts,oxford-shirt-l,900000,1800000,2,6,L,White",
      "Leather Dress Belt,Accessories,belt-blk-34,500000,1100000,3,5,34,Black",
    ].join("\n");

    const importRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/catalog/csv/import`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${reg.accessToken}`,
        },
        body: JSON.stringify({ csvText: validCsv }),
      },
    );
    assert.equal(importRes.status, 200);
    const importBody = (await importRes.json()) as {
      importedProductsCount: number;
      importedVariantsCount: number;
    };
    assert.equal(importBody.importedProductsCount, 2);
    assert.equal(importBody.importedVariantsCount, 3);

    const exportCatalogRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/catalog/csv/export`,
      {
        headers: { authorization: `Bearer ${reg.accessToken}` },
      },
    );
    assert.equal(exportCatalogRes.status, 200);
    assert.ok(
      exportCatalogRes.headers.get("content-type")?.includes("text/csv"),
    );
    const exportedCsvText = await exportCatalogRes.text();
    assert.ok(exportedCsvText.includes("OXFORD-SHIRT-M"));
    assert.ok(exportedCsvText.includes("attr_color,attr_size"));

    const exportLedgerRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/ledger/csv/export`,
      {
        headers: { authorization: `Bearer ${reg.accessToken}` },
      },
    );
    assert.equal(exportLedgerRes.status, 200);
    const exportedLedgerCsv = await exportLedgerRes.text();
    assert.ok(exportedLedgerCsv.includes("Initial opening stock"));

    // 5. POS Webhook HMAC Verification + Idempotency + Automated Low-Stock Activity Alert
    console.log("5) Testing POS Webhook HMAC verification, retry idempotency & low-stock alerts...");
    const secretRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/webhooks/secret`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${reg.accessToken}` },
      },
    );
    assert.equal(secretRes.status, 201);
    const { webhookSecret } = (await secretRes.json()) as {
      webhookSecret: string;
    };
    assert.ok(webhookSecret.startsWith("whsec_"));

    const posPayload = JSON.stringify({
      eventId: `pos_sale_${runId}_001`,
      eventType: "POS_SALE",
      sku: "OXFORD-SHIRT-M",
      quantity: 3, // Drops stock from 4 -> 1 (below low_stock_threshold of 2!)
      note: "Shop floor barcode checkout #104",
    });

    // 5a. Tampered signature MUST be rejected with 401
    const badSigRes = await fetch(
      `${baseUrl}/webhooks/workspaces/${workspaceId}/pos`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-stockflow-signature": "sha256=deadbeef",
        },
        body: posPayload,
      },
    );
    assert.equal(badSigRes.status, 401);

    // 5b. Valid HMAC signature processes the sale once (4 -> 1)
    const validSig = computeWebhookSignature(webhookSecret, posPayload);
    const firstPosRes = await fetch(
      `${baseUrl}/webhooks/workspaces/${workspaceId}/pos`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-stockflow-signature": validSig,
        },
        body: posPayload,
      },
    );
    assert.equal(firstPosRes.status, 200);
    const firstPosBody = (await firstPosRes.json()) as {
      status: string;
      stockSummary: { currentStock: number; isLowStock: boolean };
    };
    assert.equal(firstPosBody.status, "processed");
    assert.equal(firstPosBody.stockSummary.currentStock, 1);
    assert.equal(firstPosBody.stockSummary.isLowStock, true);

    // 5c. Retrying the EXACT same webhook eventId MUST be ignored without double-deducting!
    const retryPosRes = await fetch(
      `${baseUrl}/webhooks/workspaces/${workspaceId}/pos`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-stockflow-signature": validSig,
        },
        body: posPayload,
      },
    );
    assert.equal(retryPosRes.status, 200);
    const retryPosBody = (await retryPosRes.json()) as { status: string };
    assert.equal(retryPosBody.status, "duplicate_ignored");

    // Confirm stock is STILL 1 (not -2!)
    const productsRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/products?search=OXFORD-SHIRT-M`,
      {
        headers: { authorization: `Bearer ${reg.accessToken}` },
      },
    );
    const productsBody = (await productsRes.json()) as {
      items: Array<{ variants: Array<{ sku: string; currentStock: number }> }>;
    };
    const oxfordM = productsBody.items[0].variants.find(
      (v) => v.sku === "OXFORD-SHIRT-M",
    );
    assert.equal(oxfordM?.currentStock, 1);

    // 6. Verify Live Activity Feed contains CSV_IMPORT, POS_SALE, and LOW_STOCK_ALERT
    const activityRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/activity`,
      {
        headers: { authorization: `Bearer ${reg.accessToken}` },
      },
    );
    assert.equal(activityRes.status, 200);
    const activities = (await activityRes.json()) as Array<{
      eventType: string;
      summary: string;
    }>;
    const eventTypes = new Set(activities.map((a) => a.eventType));
    assert.ok(eventTypes.has("CSV_IMPORT"));
    assert.ok(eventTypes.has("WEBHOOK_SECRET_ROTATED"));
    assert.ok(eventTypes.has("POS_SALE"));
    assert.ok(eventTypes.has("LOW_STOCK_ALERT"));

    console.log(
      "All Milestone 4 checks PASSED (CSV Dry-Run & Atomic Batch Import/Export, Formula-Injection Defense, HMAC POS Webhooks, Idempotency & Live Low-Stock Alerts)!",
    );
  } finally {
    if (workspaceId) {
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
  console.error("Milestone 4 verification failed:", err);
  process.exit(1);
});
