import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  buildVerificationEmailContent,
  generateVerificationToken,
  hashVerificationToken,
} from "../src/auth/email-verification.util.js";
import { signAccessToken, verifyAccessToken } from "../src/auth/jwt.util.js";
import { hashPassword, verifyPassword } from "../src/auth/password.util.js";
import { parseCsvRecords, stringifyCsv } from "../src/common/csv.util.js";
import {
  formatMinorMoney,
  fromMinorUnits,
  toMinorUnits,
} from "../src/common/money.js";
import { generateOrderPdfBuffer } from "../src/common/pdf.util.js";
import { computeLocalFeatureEmbedding } from "../src/copilot/embeddings.util.js";
import { extractTextFromPdfBuffer, chunkDocumentText } from "../src/copilot/pdf-text.util.js";
import { OPENAPI_SPEC } from "../src/docs/openapi.spec.js";
import { detectVerifiedImageFormat } from "../src/uploads/image-signature.util.js";
import { createS3PresignedPutUrl } from "../src/uploads/s3-presign.util.js";
import {
  PERMISSIONS,
  ROLE_DEFAULT_PERMISSIONS,
  resolveEffectivePermissions,
} from "../src/workspaces/permissions.js";
import {
  isValidIanaTimezone,
  resolveTimezoneFromLocation,
} from "../src/workspaces/timezone.util.js";

// Valid minimal 1x1 transparent PNG
const ONE_BY_ONE_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

describe("StockFlow Backend Core Unit Suite", () => {
  it("hashes passwords with unique scrypt salts and verifies in constant time", async () => {
    const h1 = await hashPassword("StockFlow2027!");
    const h2 = await hashPassword("StockFlow2027!");
    expect(h1).not.toBe(h2);
    expect(await verifyPassword("StockFlow2027!", h1)).toBe(true);
    expect(await verifyPassword("WrongPassword", h1)).toBe(false);
  });

  it("signs HS256 JWTs and rejects tampered or expired tokens", () => {
    const tok = signAccessToken({
      sub: "11111111-1111-4111-8111-111111111111",
      email: "esther@stockflow.app",
    });
    expect(verifyAccessToken(tok)?.email).toBe("esther@stockflow.app");
    expect(verifyAccessToken(`${tok}x`)).toBeNull();
    const expired = signAccessToken(
      { sub: "11111111-1111-4111-8111-111111111111", email: "a@b.co" },
      -10,
    );
    expect(verifyAccessToken(expired)).toBeNull();
  });

  it("converts and formats minor-unit currency integers without float drift", () => {
    expect(toMinorUnits(18500)).toBe(1850000);
    expect(fromMinorUnits(1850000)).toBe(18500);
    expect(formatMinorMoney(1850000, "NGN")).toContain("18,500.00");
    expect(formatMinorMoney(2900, "USD")).toBe("$29.00");
  });

  it("parses RFC 4180 CSV and neutralizes OWASP spreadsheet formula injection", () => {
    const csv = stringifyCsv(
      ["product_name", "sku", "delta"],
      [["=HYPERLINK(\"http://evil\")", 'ANKARA-"GOLD"-M', -4]],
    );
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain(",-4\r\n");

    const parsed = parseCsvRecords(csv);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0].values.sku).toBe('ANKARA-"GOLD"-M');
  });

  it("generates valid PDF 1.4 invoices and extracts text from FlateDecode PDFs", () => {
    const invoicePdf = generateOrderPdfBuffer({
      documentTitle: "INVOICE",
      workspaceName: "Lagos MegaMart",
      currencyCode: "NGN",
      orderNumber: "SO-20270101-ABCD",
      status: "FULFILLED",
      issueDateIso: "2027-01-01T10:00:00.000Z",
      counterpartyLabel: "BILL TO",
      counterpartyName: "Ikeja Boutique",
      items: [
        {
          sku: "USBC-65W-BLK",
          description: "65W GaN Charger",
          quantity: 2,
          unitPriceMinor: 1850000,
          lineTotalMinor: 3700000,
        },
      ],
      totalAmountMinor: 3700000,
    });

    const extracted = extractTextFromPdfBuffer(invoicePdf);
    expect(extracted).toContain("SO-20270101-ABCD");
    expect(extracted).toContain("NGN 37,000.00");

    // Also verify zlib FlateDecode stream extraction + overlapping chunking
    const compressedStream = deflateSync(
      Buffer.from("BT /F1 11 Tf (SKU-900 Wholesale NGN 5,000) Tj ET", "latin1"),
    );
    const flatePdf = Buffer.concat([
      Buffer.from(
        `%PDF-1.4\n1 0 obj << /Filter /FlateDecode /Length ${compressedStream.length} >>\nstream\n`,
        "latin1",
      ),
      compressedStream,
      Buffer.from("\nendstream\nendobj\n%%EOF\n", "latin1"),
    ]);
    expect(extractTextFromPdfBuffer(flatePdf)).toContain("SKU-900 Wholesale");

    const chunks = chunkDocumentText("A".repeat(1200), {
      chunkSize: 500,
      chunkOverlap: 100,
    });
    expect(chunks.length).toBeGreaterThanOrEqual(3);
  });

  it("produces L2-normalized 1536-d vectors for pgvector cosine similarity", () => {
    const v = computeLocalFeatureEmbedding("USBC-65W-BLK wholesale charger");
    expect(v).toHaveLength(1536);
    const norm = Math.sqrt(v.reduce((acc, n) => acc + n * n, 0));
    expect(norm).toBeCloseTo(1, 3);
  });

  it("verifies binary image magic bytes and rejects disguised SVG/HTML XSS payloads", () => {
    expect(detectVerifiedImageFormat(ONE_BY_ONE_PNG)).toEqual({
      ext: "png",
      mimeType: "image/png",
    });

    const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    expect(detectVerifiedImageFormat(fakeJpeg)).toEqual({
      ext: "jpg",
      mimeType: "image/jpeg",
    });

    const disguisedSvg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>',
      "utf8",
    );
    expect(detectVerifiedImageFormat(disguisedSvg)).toBeNull();
  });

  it("signs AWS SigV4 presigned PUT URLs for S3 / Cloudflare R2", () => {
    const signed = createS3PresignedPutUrl({
      config: {
        endpoint: "https://acct.r2.cloudflarestorage.com",
        region: "auto",
        bucket: "stockflow-media",
        accessKeyId: "AKIAIOSFODNN7EXAMPLE",
        secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
        publicBaseUrl: "https://cdn.stockflow.app",
      },
      objectKey: "products/ws-1/photo.png",
      contentType: "image/png",
    });

    expect(signed.storage).toBe("s3");
    expect(signed.uploadUrl).toContain("X-Amz-Algorithm=AWS4-HMAC-SHA256");
    expect(signed.uploadUrl).toContain("X-Amz-Signature=");
    expect(signed.publicUrl).toBe(
      "https://cdn.stockflow.app/products/ws-1/photo.png",
    );
  });

  it("exports a valid OpenAPI 3.0.3 spec covering all core endpoints and security schemes", () => {
    expect(OPENAPI_SPEC.openapi).toBe("3.0.3");
    expect(OPENAPI_SPEC.info.title).toContain("StockPulse");
    expect(OPENAPI_SPEC.components.schemas).toHaveProperty("SalesChannel");
    expect(OPENAPI_SPEC.components.schemas).toHaveProperty("Permission");
    expect(OPENAPI_SPEC.components.schemas).toHaveProperty(
      "PermissionsOverride",
    );
    expect(OPENAPI_SPEC.components.securitySchemes).toHaveProperty("BearerAuth");
    expect(OPENAPI_SPEC.components.securitySchemes).toHaveProperty(
      "WebhookHmacAuth",
    );
    expect(OPENAPI_SPEC.paths).toHaveProperty("/auth/demo");
    expect(OPENAPI_SPEC.paths).toHaveProperty("/auth/verify-email");
    expect(OPENAPI_SPEC.paths).toHaveProperty("/auth/resend-verification");
    expect(OPENAPI_SPEC.paths).toHaveProperty("/auth/me/resend-verification");
    expect(OPENAPI_SPEC.paths).toHaveProperty("/workspaces/permissions/catalog");
    expect(OPENAPI_SPEC.paths["/workspaces/{workspaceId}"]).toHaveProperty(
      "patch",
    );
    expect(OPENAPI_SPEC.paths).toHaveProperty(
      "/workspaces/{workspaceId}/members/{memberId}/permissions",
    );
    expect(OPENAPI_SPEC.paths).toHaveProperty(
      "/workspaces/{workspaceId}/dashboard",
    );
    expect(OPENAPI_SPEC.paths).toHaveProperty(
      "/workspaces/{workspaceId}/ledger/movements",
    );
    expect(OPENAPI_SPEC.paths).toHaveProperty(
      "/workspaces/{workspaceId}/sales-orders/{orderId}/invoice.pdf",
    );
    expect(OPENAPI_SPEC.paths).toHaveProperty(
      "/workspaces/{workspaceId}/copilot/chat/stream",
    );
    expect(OPENAPI_SPEC.paths).toHaveProperty(
      "/webhooks/workspaces/{workspaceId}/pos",
    );
  });

  it("resolves effective RBAC permissions from role defaults and grant/revoke overrides", () => {
    expect(ROLE_DEFAULT_PERMISSIONS.ADMIN).toHaveLength(PERMISSIONS.length);
    expect(ROLE_DEFAULT_PERMISSIONS.MANAGER).toHaveLength(16);
    expect(ROLE_DEFAULT_PERMISSIONS.VIEWER).toHaveLength(7);

    // VIEWER defaults exclude write/margin/PO/team access
    const viewerDefaults = resolveEffectivePermissions("VIEWER", null);
    expect(viewerDefaults).toContain("sales_orders:read");
    expect(viewerDefaults).not.toContain("sales_orders:write");
    expect(viewerDefaults).not.toContain("purchase_orders:read");
    expect(viewerDefaults).not.toContain("margins:read");
    expect(viewerDefaults).not.toContain("team:read");

    // Granting a custom permission adds it without leaking unrelated privileges
    const viewerWithSalesWrite = resolveEffectivePermissions("VIEWER", {
      grant: ["sales_orders:write", "unknown:fake_perm"],
    });
    expect(viewerWithSalesWrite).toContain("sales_orders:write");
    expect(viewerWithSalesWrite).not.toContain("products:write");
    expect(viewerWithSalesWrite).not.toContain("margins:read");
    expect(viewerWithSalesWrite).not.toContain("unknown:fake_perm");

    // Revoking a default permission removes it cleanly
    const managerNoPoWrite = resolveEffectivePermissions("MANAGER", {
      revoke: ["purchase_orders:write"],
    });
    expect(managerNoPoWrite).toContain("purchase_orders:read");
    expect(managerNoPoWrite).not.toContain("purchase_orders:write");
  });

  it("generates hashed email verification tokens and escapes HTML in email templates", () => {
    const t1 = generateVerificationToken();
    const t2 = generateVerificationToken();
    expect(t1.rawToken).not.toBe(t2.rawToken);
    expect(t1.tokenHash).not.toBe(t1.rawToken);
    expect(t1.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(hashVerificationToken(t1.rawToken)).toBe(t1.tokenHash);

    const email = buildVerificationEmailContent({
      fullName: '<script>alert("xss")</script>',
      verifyUrl: 'https://app.stockpulse.ng/verify-email?token=abc&x="1"',
      expiresInHours: 24,
    });
    expect(email.subject).toContain("StockPulse");
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;");
    expect(email.html).toContain("&quot;1&quot;");
    expect(email.text).toContain("24 hours");
  });

  it("validates IANA timezones and derives timezone from country and city", () => {
    expect(isValidIanaTimezone("Africa/Lagos")).toBe(true);
    expect(isValidIanaTimezone("America/Los_Angeles")).toBe(true);
    expect(isValidIanaTimezone("Mars/Olympus_Mons")).toBe(false);

    // Single-timezone country resolves directly regardless of city
    expect(
      resolveTimezoneFromLocation({ country: "Nigeria", city: "Abuja" }),
    ).toBe("Africa/Lagos");
    expect(
      resolveTimezoneFromLocation({ country: "GH", city: "Kumasi" }),
    ).toBe("Africa/Accra");

    // Multi-timezone country resolves by city
    expect(
      resolveTimezoneFromLocation({
        country: "United States",
        city: "Los Angeles",
      }),
    ).toBe("America/Los_Angeles");
    expect(
      resolveTimezoneFromLocation({ country: "USA", city: "New York" }),
    ).toBe("America/New_York");

    // Unknown location uses valid browser fallback, else UTC
    expect(
      resolveTimezoneFromLocation({
        country: "Atlantis",
        city: "Poseidonia",
        fallbackTimezone: "Europe/Berlin",
      }),
    ).toBe("Europe/Berlin");
    expect(
      resolveTimezoneFromLocation({
        country: "Atlantis",
        city: "Poseidonia",
        fallbackTimezone: "Not/A_Zone",
      }),
    ).toBe("UTC");
  });
});
