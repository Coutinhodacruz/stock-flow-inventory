import "dotenv/config";
import "reflect-metadata";
import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import path from "node:path";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { eq } from "drizzle-orm";
import { AppModule } from "./app.module.js";
import { db, users, workspaces } from "./db/index.js";
import { PRODUCT_UPLOADS_ROOT } from "./uploads/uploads.service.js";

const ONE_BY_ONE_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

async function main() {
  console.log(
    "Starting NestJS app to verify Magic-Byte Image Uploads, XSS Rejection, Path-Traversal Defense & Product Linking...",
  );
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
    logger: false,
  });
  app.useBodyParser("json", { limit: "10mb" });
  await app.listen(0, "127.0.0.1");
  const baseUrl = await app.getUrl();

  const runId = Date.now();
  const email = `uploads.${runId}@stockflow.local`;
  let userId: string | null = null;
  let workspaceId: string | null = null;

  try {
    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email,
        password: "Password123!",
        fullName: "Esther Media Admin",
        workspaceName: "Yaba Boutique Studio",
        currencyCode: "NGN",
      }),
    });
    assert.equal(regRes.status, 201);
    const reg = (await regRes.json()) as {
      accessToken: string;
      user: { id: string };
      workspaces: Array<{ id: string }>;
    };
    userId = reg.user.id;
    workspaceId = reg.workspaces[0].id;
    const authHeaders = {
      "content-type": "application/json",
      authorization: `Bearer ${reg.accessToken}`,
    };

    const prodRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/products`,
      {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          name: "Silk Adire Kaftan",
          category: "Fashion",
        }),
      },
    );
    assert.equal(prodRes.status, 201);
    const product = (await prodRes.json()) as { id: string };

    // 1. Disguised SVG XSS payload claiming to be data:image/png MUST be rejected (400)!
    console.log("1) Verifying disguised SVG XSS payload is blocked by magic-byte inspection...");
    const xssSvgB64 = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(document.cookie)"></svg>',
      "utf8",
    ).toString("base64");

    const xssRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/uploads/product-image`,
      {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          imageBase64: `data:image/png;base64,${xssSvgB64}`,
          productId: product.id,
        }),
      },
    );
    assert.equal(
      xssRes.status,
      400,
      "Expected 400 Bad Request for SVG disguised as PNG",
    );

    // 2. Genuine binary PNG upload succeeds & atomically attaches imageUrl to the product
    console.log("2) Verifying genuine binary PNG upload, product linking & hardened static serving...");
    const uploadRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/uploads/product-image`,
      {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          imageBase64: `data:image/png;base64,${ONE_BY_ONE_PNG_BASE64}`,
          productId: product.id,
        }),
      },
    );
    assert.equal(uploadRes.status, 201);
    const uploaded = (await uploadRes.json()) as {
      imageUrl: string;
      mimeType: string;
      updatedProductId: string;
    };
    assert.equal(uploaded.mimeType, "image/png");
    assert.equal(uploaded.updatedProductId, product.id);

    // Confirm product row in Postgres now points to imageUrl
    const checkProdRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/products/${product.id}`,
      { headers: { authorization: `Bearer ${reg.accessToken}` } },
    );
    const checkProd = (await checkProdRes.json()) as { imageUrl: string };
    assert.equal(checkProd.imageUrl, uploaded.imageUrl);

    // Fetch served image & confirm security headers + exact bytes
    const serveRes = await fetch(uploaded.imageUrl);
    assert.equal(serveRes.status, 200);
    assert.equal(serveRes.headers.get("content-type"), "image/png");
    assert.equal(serveRes.headers.get("x-content-type-options"), "nosniff");
    assert.equal(
      serveRes.headers.get("content-security-policy"),
      "default-src 'none'",
    );
    const servedBytes = Buffer.from(await serveRes.arrayBuffer());
    assert.equal(servedBytes.toString("base64"), ONE_BY_ONE_PNG_BASE64);

    // 3. Path-traversal attempt MUST be rejected
    const traversalRes = await fetch(
      `${baseUrl}/uploads/products/${workspaceId}/..%2F..%2Fpackage.json`,
    );
    assert.ok(
      traversalRes.status === 400 || traversalRes.status === 404,
      "Expected path traversal attempt to be blocked",
    );

    console.log(
      "All Product Image Upload checks PASSED (Magic-Byte Inspection, SVG XSS Block, Product Linking, Hardened Serving & Path-Traversal Defense)!",
    );
  } finally {
    if (workspaceId) {
      await rm(path.resolve(PRODUCT_UPLOADS_ROOT, workspaceId), {
        recursive: true,
        force: true,
      });
      await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
    }
    if (userId) {
      await db.delete(users).where(eq(users.id, userId));
    }
    await app.close();
  }
}

main().catch((err) => {
  console.error("Uploads verification failed:", err);
  process.exit(1);
});
