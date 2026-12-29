import "dotenv/config";
import "reflect-metadata";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { NestFactory } from "@nestjs/core";
import { eq } from "drizzle-orm";
import { AppModule } from "./app.module.js";
import { db, stockLedger, users, workspaces } from "./db/index.js";

/**
 * Helper that constructs a real PDF 1.4 binary with a zlib `/Filter /FlateDecode`
 * compressed content stream to test binary supplier PDF ingestion end-to-end.
 */
function buildCompressedSupplierPdf(lines: string[]): Buffer {
  const escapedLines = lines.map((line, idx) => {
    const safe = line
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");
    return `BT /F1 11 Tf 1 0 0 1 40 ${760 - idx * 18} Tm (${safe}) Tj ET`;
  });

  const rawStream = escapedLines.join("\n");
  const compressed = deflateSync(Buffer.from(rawStream, "latin1"));

  const prefix = Buffer.from(
    [
      "%PDF-1.4",
      "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
      "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
      "3 0 obj << /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj",
      "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
      `5 0 obj << /Filter /FlateDecode /Length ${compressed.length} >>\nstream\n`,
    ].join("\n"),
    "latin1",
  );

  const suffix = Buffer.from("\nendstream\nendobj\n%%EOF\n", "latin1");
  return Buffer.concat([prefix, compressed, suffix]);
}

async function main() {
  console.log(
    "Starting NestJS app to verify AI Co-Pilot (FlateDecode PDF extraction, pgvector HNSW RAG, Live SQL Stockout Forecast, Tenant Isolation & SSE Streaming)...",
  );
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
    logger: false,
  });
  await app.listen(0, "127.0.0.1");
  const baseUrl = await app.getUrl();

  const runId = Date.now();
  const emailA = `copilot.a.${runId}@stockflow.local`;
  const emailB = `copilot.b.${runId}@stockflow.local`;

  let userAId: string | null = null;
  let userBId: string | null = null;
  let workspaceAId: string | null = null;
  let workspaceBId: string | null = null;

  try {
    // 1. Register Tenant A and Tenant B
    const regARes = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: emailA,
        password: "Password123!",
        fullName: "Esther Tenant A",
        workspaceName: "Ikeja Tech Wholesale",
        currencyCode: "NGN",
      }),
    });
    assert.equal(regARes.status, 201);
    const regA = (await regARes.json()) as {
      accessToken: string;
      user: { id: string };
      workspaces: Array<{ id: string }>;
    };
    userAId = regA.user.id;
    workspaceAId = regA.workspaces[0].id;
    const headersA = {
      "content-type": "application/json",
      authorization: `Bearer ${regA.accessToken}`,
    };

    const regBRes = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: emailB,
        password: "Password123!",
        fullName: "Other Shop Owner",
        workspaceName: "Surulere Pharmacy",
        currencyCode: "NGN",
      }),
    });
    assert.equal(regBRes.status, 201);
    const regB = (await regBRes.json()) as {
      accessToken: string;
      user: { id: string };
      workspaces: Array<{ id: string }>;
    };
    userBId = regB.user.id;
    workspaceBId = regB.workspaces[0].id;

    // 2. Create live SKU inventory + simulate high sales velocity so 14-day stockout forecaster triggers
    console.log("1) Seeding live SKU & sales velocity in Tenant A...");
    const prodRes = await fetch(
      `${baseUrl}/workspaces/${workspaceAId}/products`,
      {
        method: "POST",
        headers: headersA,
        body: JSON.stringify({
          name: "USB-C Fast Charger 65W",
          category: "Electronics",
          variants: [
            {
              sku: "USBC-65W-BLK",
              attributes: { color: "Black" },
              costPriceMinor: 1120000,
              sellingPriceMinor: 1850000,
              lowStockThreshold: 5,
              initialStock: 14,
            },
          ],
        }),
      },
    );
    assert.equal(prodRes.status, 201);
    const prod = (await prodRes.json()) as {
      variants: Array<{ id: string; sku: string }>;
    };
    const variantId = prod.variants[0].id;

    // Sell 10 units -> 4 units left, velocity = 10/day -> 0.4 days remaining (< 14-day horizon!)
    const outRes = await fetch(
      `${baseUrl}/workspaces/${workspaceAId}/ledger/movements`,
      {
        method: "POST",
        headers: headersA,
        body: JSON.stringify({
          variantId,
          movementType: "OUT",
          quantityDelta: -10,
          note: "Wholesale counter orders",
        }),
      },
    );
    assert.equal(outRes.status, 201);

    // 3. Upload a real zlib FlateDecode compressed binary PDF supplier price list + 2nd price list + distractor doc
    console.log("2) Uploading compressed binary supplier PDF & indexing into pgvector...");
    const supplierPdfBuffer = buildCompressedSupplierPdf([
      "Computer Village March 2027 Wholesale Price List",
      "Item SKU: USBC-65W-BLK (65W GaN USB-C Charger Black)",
      "Unit Wholesale Cost: NGN 10,800.00 | Minimum Order Quantity (MOQ): 20 units",
      "Lead Time: 2 business days within Lagos",
    ]);

    const pdfUploadRes = await fetch(
      `${baseUrl}/workspaces/${workspaceAId}/copilot/documents`,
      {
        method: "POST",
        headers: headersA,
        body: JSON.stringify({
          fileName: "cv-march-2027-pricelist.pdf",
          pdfBase64: supplierPdfBuffer.toString("base64"),
          supplierName: "Computer Village Distributors",
          effectiveDate: "2027-03-01",
        }),
      },
    );
    assert.equal(pdfUploadRes.status, 201);
    const pdfUploadBody = (await pdfUploadRes.json()) as {
      chunkCount: number;
      preview: string;
    };
    assert.ok(pdfUploadBody.chunkCount >= 1);
    assert.ok(pdfUploadBody.preview.includes("USBC-65W-BLK"));

    // Upload an older February supplier price list & an unrelated packaging catalog
    await fetch(`${baseUrl}/workspaces/${workspaceAId}/copilot/documents`, {
      method: "POST",
      headers: headersA,
      body: JSON.stringify({
        fileName: "alaba-feb-2027-pricelist.pdf",
        contentText:
          "Alaba International Feb 2027 Price List. SKU USBC-65W-BLK wholesale unit price NGN 11,600.00 with MOQ 10 units.",
        supplierName: "Alaba Electronics Hub",
      }),
    });

    await fetch(`${baseUrl}/workspaces/${workspaceAId}/copilot/documents`, {
      method: "POST",
      headers: headersA,
      body: JSON.stringify({
        fileName: "cardboard-boxes-2027.pdf",
        contentText:
          "Corrugated brown shipping cartons, bubble wrap rolls, and kraft paper tape bulk packaging supplies.",
      }),
    });

    // 4. Query AI Co-Pilot combining pgvector supplier citations + 14-day SQL stockout forecast
    console.log("3) Testing pgvector semantic ranking + 14-day SQL stockout tool-calling...");
    const chatRes = await fetch(
      `${baseUrl}/workspaces/${workspaceAId}/copilot/chat`,
      {
        method: "POST",
        headers: headersA,
        body: JSON.stringify({
          question:
            "Which SKUs will run out in the next 14 days and compare wholesale unit cost for USBC-65W-BLK across supplier price lists?",
          topK: 2,
          horizonDays: 14,
        }),
      },
    );
    assert.equal(chatRes.status, 200);
    const chatBody = (await chatRes.json()) as {
      answer: string;
      citations: Array<{ fileName: string; similarity: number; excerpt: string }>;
      liveInsights: {
        stockoutRisks: Array<{
          sku: string;
          currentStock: number;
          willRunOutWithinHorizon: boolean;
        }>;
      };
    };

    assert.equal(chatBody.liveInsights.stockoutRisks.length, 1);
    assert.equal(chatBody.liveInsights.stockoutRisks[0].sku, "USBC-65W-BLK");
    assert.equal(
      chatBody.liveInsights.stockoutRisks[0].willRunOutWithinHorizon,
      true,
    );

    // Top 2 pgvector citations MUST be the two USBC-65W-BLK price lists (beating the distractor box catalog!)
    const citedFiles = chatBody.citations.map((c) => c.fileName);
    assert.ok(citedFiles.includes("cv-march-2027-pricelist.pdf"));
    assert.ok(citedFiles.includes("alaba-feb-2027-pricelist.pdf"));
    assert.ok(!citedFiles.includes("cardboard-boxes-2027.pdf"));

    // 5. Cross-Tenant pgvector RAG Isolation: Tenant B MUST NEVER retrieve Tenant A's vector embeddings!
    console.log("4) Verifying Cross-Tenant pgvector RAG isolation (Tenant B -> 0 citations)...");
    const tenantBChatRes = await fetch(
      `${baseUrl}/workspaces/${workspaceBId}/copilot/chat`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${regB.accessToken}`,
        },
        body: JSON.stringify({
          question: "USBC-65W-BLK Computer Village wholesale price list",
          topK: 4,
        }),
      },
    );
    assert.equal(tenantBChatRes.status, 200);
    const tenantBChat = (await tenantBChatRes.json()) as {
      citations: unknown[];
    };
    assert.equal(
      tenantBChat.citations.length,
      0,
      "Expected 0 leaked citations across tenants!",
    );

    // 6. Verify SSE Streaming endpoint (`text/event-stream`)
    console.log("5) Verifying SSE streaming AI chat endpoint (event: meta / delta / done)...");
    const streamRes = await fetch(
      `${baseUrl}/workspaces/${workspaceAId}/copilot/chat/stream`,
      {
        method: "POST",
        headers: headersA,
        body: JSON.stringify({
          question: "Summarize USBC-65W-BLK stockout risk",
        }),
      },
    );
    assert.equal(streamRes.status, 200);
    assert.ok(
      streamRes.headers.get("content-type")?.includes("text/event-stream"),
    );
    const sseBody = await streamRes.text();
    assert.ok(sseBody.includes("event: meta\n"));
    assert.ok(sseBody.includes("event: delta\n"));
    assert.ok(sseBody.includes("event: done\n"));

    console.log(
      "All Milestone 6 checks PASSED (Compressed PDF Extraction, pgvector HNSW Cosine Search, 14-Day Stockout SQL Tool, Tenant Isolation & SSE Streaming)!",
    );
  } finally {
    if (workspaceAId) {
      await db
        .delete(stockLedger)
        .where(eq(stockLedger.workspaceId, workspaceAId));
      await db.delete(workspaces).where(eq(workspaces.id, workspaceAId));
    }
    if (workspaceBId) {
      await db.delete(workspaces).where(eq(workspaces.id, workspaceBId));
    }
    if (userAId) {
      await db.delete(users).where(eq(users.id, userAId));
    }
    if (userBId) {
      await db.delete(users).where(eq(users.id, userBId));
    }
    await app.close();
  }
}

main().catch((err) => {
  console.error("Milestone 6 verification failed:", err);
  process.exit(1);
});
