/**
 * Formal OpenAPI 3.0.3 specification for the StockFlow Backend API.
 * Served live at `GET /openapi.json` and interactively via Swagger UI at `GET /docs`.
 */

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

const workspaceIdParam = {
  name: "workspaceId",
  in: "path",
  required: true,
  schema: { type: "string", format: "uuid" },
  description: "Target tenant workspace UUID.",
};

const uuidPathParam = (name: string, description: string) => ({
  name,
  in: "path",
  required: true,
  schema: { type: "string", format: "uuid" },
  description,
});

const jsonContent = (schema: Record<string, unknown>) => ({
  "application/json": { schema },
});

const standardErrorResponses = {
  "400": { $ref: "#/components/responses/BadRequest" },
  "401": { $ref: "#/components/responses/Unauthorized" },
  "403": { $ref: "#/components/responses/Forbidden" },
  "404": { $ref: "#/components/responses/NotFound" },
};

const bearerSecurity = [{ BearerAuth: [] }];

export const OPENAPI_SPEC = {
  openapi: "3.0.3",
  info: {
    title: "StockPulse Inventory & AI Co-Pilot API",
    version: "0.1.0",
    description:
      "Multi-tenant B2B Inventory, Immutable Stock Ledger, Social-Commerce Channel Tracking, Branded PDF 1.4, and Hybrid `pgvector` RAG AI Co-Pilot backend built with **NestJS 12**, **Drizzle ORM**, **PostgreSQL 16 (`pgvector`)**, and **Zod**.\n\n" +
      "### Key Integration Rules\n" +
      "- **Money is always integer minor units (`BIGINT`):** kobo for `NGN` (`₦18,500.00` = `1850000`), cents for `USD` (`$29.00` = `2900`).\n" +
      "- **Fastest way to test:** Execute `POST /auth/demo` with `{ \"role\": \"ADMIN\" }`, copy `accessToken`, click **Authorize** above, and paste it.\n" +
      "- **RBAC profit-margin privacy:** `costPriceMinor` and `unitMarginMinor` are returned as `null` for `MANAGER` and `VIEWER` roles.",
    contact: {
      name: "StockFlow Engineering",
    },
  },
  servers: [
    {
      url: "http://localhost:4000",
      description: "Local Development Server",
    },
  ],
  tags: [
    { name: "Health", description: "Liveness & PostgreSQL readiness probes" },
    { name: "Auth", description: "JWT authentication & 1-click Live Demo login" },
    { name: "Workspaces", description: "Multi-tenant workspaces & team RBAC management" },
    { name: "Dashboard", description: "Single-trip parallel KPI aggregation" },
    { name: "Suppliers", description: "B2B supplier directory" },
    { name: "Catalog", description: "Products, SKU variants, low-stock alerts & bulk CSV import/export" },
    { name: "Uploads", description: "Magic-byte verified product image uploads & S3/R2 SigV4 presigning" },
    { name: "Stock Ledger", description: "Append-only atomic inventory ledger & keyset cursor pagination" },
    { name: "Orders", description: "Sales/Purchase order state machine & PDF 1.4 invoices/POs" },
    { name: "Webhooks & Activity", description: "HMAC-signed idempotent POS ingestion & live activity feed" },
    { name: "AI Co-Pilot", description: "Hybrid pgvector RAG + live SQL 14-day stockout forecasting & SSE streaming" },
  ],
  components: {
    securitySchemes: {
      BearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "HS256 JWT returned by `/auth/login`, `/auth/register`, or `/auth/demo`.",
      },
      WebhookHmacAuth: {
        type: "apiKey",
        in: "header",
        name: "x-stockpulse-signature",
        description: "Format: `sha256=<hex(HMAC_SHA256(webhookSecret, rawJsonBody))>` (also accepts legacy `x-stockflow-signature`).",
      },
    },
    responses: {
      BadRequest: {
        description: "Validation failed, invalid state transition, or insufficient stock",
        content: jsonContent(ref("ValidationErrorResponse")),
      },
      Unauthorized: {
        description: "Missing/invalid JWT Bearer token or invalid webhook HMAC signature",
        content: jsonContent(ref("ErrorResponse")),
      },
      Forbidden: {
        description: "Cross-tenant access denied or insufficient workspace RBAC role",
        content: jsonContent(ref("ErrorResponse")),
      },
      NotFound: {
        description: "Requested resource does not exist in the active workspace",
        content: jsonContent(ref("ErrorResponse")),
      },
      Conflict: {
        description: "Duplicate email, SKU, or existing workspace membership",
        content: jsonContent(ref("ErrorResponse")),
      },
      TooManyRequests: {
        description: "Rate limit exceeded",
        content: jsonContent(ref("RateLimitErrorResponse")),
      },
    },
    schemas: {
      WorkspaceRole: {
        type: "string",
        enum: ["ADMIN", "MANAGER", "VIEWER"],
      },
      OnboardingStep: {
        type: "string",
        enum: ["VERIFY_EMAIL", "CREATE_WORKSPACE", "DASHBOARD"],
        description:
          "Guides the frontend through Register -> Verify Email -> Set Up Workspace -> Dashboard.",
      },
      Permission: {
        type: "string",
        enum: [
          "dashboard:read",
          "products:read",
          "products:write",
          "catalog:import",
          "margins:read",
          "margins:write",
          "ledger:read",
          "ledger:adjust",
          "sales_orders:read",
          "sales_orders:write",
          "purchase_orders:read",
          "purchase_orders:write",
          "suppliers:read",
          "suppliers:write",
          "activity:read",
          "copilot:use",
          "copilot:documents:write",
          "team:read",
          "team:manage",
          "settings:read",
          "settings:manage",
          "webhooks:manage",
        ],
      },
      PermissionsOverride: {
        type: "object",
        properties: {
          grant: { type: "array", items: ref("Permission") },
          revoke: { type: "array", items: ref("Permission") },
        },
        description:
          "Optional per-member overrides layered on top of role default permissions (`defaults + grant - revoke`). Keys cannot appear in both arrays.",
      },
      OrderStatus: {
        type: "string",
        enum: ["DRAFT", "CONFIRMED", "FULFILLED", "CANCELLED"],
      },
      SalesChannel: {
        type: "string",
        enum: ["DIRECT", "WHATSAPP", "INSTAGRAM", "TIKTOK", "WALK_IN", "OTHER"],
      },
      MovementType: {
        type: "string",
        enum: ["IN", "OUT", "ADJUSTMENT"],
      },
      ErrorResponse: {
        type: "object",
        properties: {
          statusCode: { type: "integer", example: 403 },
          message: { type: "string", example: "You do not have access to this workspace" },
        },
      },
      ValidationErrorResponse: {
        type: "object",
        properties: {
          message: { type: "string", example: "Validation failed" },
          errors: {
            type: "array",
            items: {
              type: "object",
              properties: {
                path: { type: "string", example: "variants.0.sku" },
                message: { type: "string", example: "SKU must be at least 2 characters" },
              },
            },
          },
        },
      },
      RateLimitErrorResponse: {
        type: "object",
        properties: {
          statusCode: { type: "integer", example: 429 },
          message: { type: "string", example: "Too many requests. Please retry after 42s." },
          retryAfterSeconds: { type: "integer", example: 42 },
        },
      },
      User: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          email: { type: "string", format: "email" },
          fullName: { type: "string", example: "Esther Founder" },
          avatarUrl: { type: "string", nullable: true },
          emailVerified: { type: "boolean", example: false },
          emailVerifiedAt: { type: "string", format: "date-time", nullable: true },
        },
      },
      WorkspaceSummary: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          name: { type: "string", example: "Lagos MegaMart & Tech Hub (Live Demo)" },
          slug: { type: "string", example: "lagos-megamart-demo" },
          currencyCode: { type: "string", example: "NGN" },
          subscriptionTier: { type: "string", enum: ["STARTER", "GROWTH", "PRO"] },
          industry: { type: "string", nullable: true, example: "Retail & ecommerce" },
          country: { type: "string", nullable: true, example: "Nigeria" },
          city: { type: "string", nullable: true, example: "Lagos" },
          timezone: { type: "string", example: "Africa/Lagos", description: "Auto-derived IANA timezone from country + city (defaults to UTC if unresolved)" },
          businessEmail: { type: "string", format: "email", nullable: true },
          phone: { type: "string", nullable: true, example: "+2348095550101" },
          address: { type: "string", nullable: true, example: "24 Allen Avenue, Ikeja, Lagos" },
          logoUrl: { type: "string", format: "uri", nullable: true },
          taxId: { type: "string", nullable: true, example: "RC-1849201" },
          role: ref("WorkspaceRole"),
          permissions: { type: "array", items: ref("Permission") },
          joinedAt: { type: "string", format: "date-time" },
        },
      },
      AuthResponse: {
        type: "object",
        properties: {
          accessToken: { type: "string" },
          user: ref("User"),
          workspaces: { type: "array", items: ref("WorkspaceSummary") },
          nextStep: ref("OnboardingStep"),
        },
      },
      WorkspaceMember: {
        type: "object",
        properties: {
          memberId: { type: "string", format: "uuid" },
          userId: { type: "string", format: "uuid" },
          email: { type: "string", format: "email" },
          fullName: { type: "string" },
          avatarUrl: { type: "string", nullable: true },
          role: ref("WorkspaceRole"),
          permissionsOverride: {
            allOf: [ref("PermissionsOverride")],
            nullable: true,
          },
          permissions: { type: "array", items: ref("Permission") },
          hasActivatedAccount: { type: "boolean" },
          invitedAt: { type: "string", format: "date-time" },
        },
      },
      Supplier: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          workspaceId: { type: "string", format: "uuid" },
          name: { type: "string", example: "Computer Village Wholesale Ltd" },
          contactEmail: { type: "string", nullable: true },
          phone: { type: "string", nullable: true },
          address: { type: "string", nullable: true },
          createdAt: { type: "string", format: "date-time" },
        },
      },
      ProductVariant: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          workspaceId: { type: "string", format: "uuid" },
          productId: { type: "string", format: "uuid" },
          sku: { type: "string", example: "USBC-65W-BLK" },
          attributes: {
            type: "object",
            additionalProperties: { type: "string" },
            example: { color: "Black", plug: "UK 3-Pin" },
          },
          costPriceMinor: {
            type: "integer",
            format: "int64",
            nullable: true,
            description: "Null for MANAGER and VIEWER roles",
            example: 1080000,
          },
          sellingPriceMinor: { type: "integer", format: "int64", example: 1850000 },
          unitMarginMinor: {
            type: "integer",
            format: "int64",
            nullable: true,
            description: "Null for MANAGER and VIEWER roles",
            example: 770000,
          },
          lowStockThreshold: { type: "integer", example: 6 },
          currentStock: { type: "integer", example: 18 },
          isLowStock: { type: "boolean", example: false },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      Product: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          workspaceId: { type: "string", format: "uuid" },
          name: { type: "string", example: "65W GaN Fast USB-C Charger" },
          description: { type: "string", nullable: true },
          category: { type: "string", nullable: true, example: "Electronics" },
          imageUrl: { type: "string", nullable: true },
          isActive: { type: "boolean", example: true },
          variants: { type: "array", items: ref("ProductVariant") },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      StockLedgerEntry: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          workspaceId: { type: "string", format: "uuid" },
          variantId: { type: "string", format: "uuid" },
          sku: { type: "string", example: "USBC-65W-BLK" },
          variantAttributes: { type: "object", additionalProperties: { type: "string" } },
          productId: { type: "string", format: "uuid" },
          productName: { type: "string" },
          movementType: ref("MovementType"),
          quantityDelta: { type: "integer", example: -4 },
          balanceAfter: { type: "integer", example: 14 },
          referenceType: {
            type: "string",
            enum: ["SALES_ORDER", "PURCHASE_ORDER", "MANUAL"],
          },
          referenceId: { type: "string", format: "uuid", nullable: true },
          note: { type: "string", nullable: true },
          createdBy: { type: "string", format: "uuid", nullable: true },
          createdByName: { type: "string", nullable: true },
          createdAt: { type: "string", format: "date-time" },
        },
      },
      OrderLineItemDetail: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          variantId: { type: "string", format: "uuid" },
          sku: { type: "string" },
          attributes: { type: "object", additionalProperties: { type: "string" } },
          productName: { type: "string" },
          quantity: { type: "integer", example: 2 },
          unitPriceMinor: { type: "integer", format: "int64", example: 1850000 },
          lineTotalMinor: { type: "integer", format: "int64", example: 3700000 },
        },
      },
      SalesOrder: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          workspaceId: { type: "string", format: "uuid" },
          orderNumber: { type: "string", example: "SO-20270105-A1B2C3" },
          partyName: { type: "string", example: "Chidinma Tech Hub (Ikeja)" },
          partyEmail: { type: "string", nullable: true },
          status: ref("OrderStatus"),
          channel: ref("SalesChannel"),
          totalAmountMinor: { type: "integer", format: "int64", example: 3700000 },
          notes: { type: "string", nullable: true },
          items: { type: "array", items: ref("OrderLineItemDetail") },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      PurchaseOrder: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          workspaceId: { type: "string", format: "uuid" },
          orderNumber: { type: "string", example: "PO-20270105-D4E5F6" },
          supplierId: { type: "string", format: "uuid" },
          supplier: ref("Supplier"),
          status: ref("OrderStatus"),
          totalAmountMinor: { type: "integer", format: "int64" },
          notes: { type: "string", nullable: true },
          items: { type: "array", items: ref("OrderLineItemDetail") },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      ActivityLog: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          workspaceId: { type: "string", format: "uuid" },
          eventType: { type: "string", example: "LOW_STOCK_ALERT" },
          summary: { type: "string" },
          metadata: { type: "object", additionalProperties: true },
          actorUserId: { type: "string", format: "uuid", nullable: true },
          actorName: { type: "string", nullable: true },
          createdAt: { type: "string", format: "date-time" },
        },
      },
      CopilotCitation: {
        type: "object",
        properties: {
          documentId: { type: "string", format: "uuid" },
          fileName: { type: "string", example: "computer-village-q1-2027-pricelist.pdf" },
          chunkIndex: { type: "integer", example: 0 },
          similarity: { type: "number", format: "float", example: 0.8421 },
          excerpt: { type: "string" },
          metadata: { type: "object", additionalProperties: true },
        },
      },
      CopilotChatResponse: {
        type: "object",
        properties: {
          answer: { type: "string" },
          provider: { type: "string", enum: ["anthropic", "openai", "local-grounded"] },
          citations: { type: "array", items: ref("CopilotCitation") },
          liveInsights: {
            type: "object",
            properties: {
              horizonDays: { type: "integer", example: 14 },
              snapshot: { type: "object", additionalProperties: true },
              stockoutRisks: { type: "array", items: { type: "object", additionalProperties: true } },
              matchingSkus: { type: "array", items: { type: "object", additionalProperties: true } },
            },
          },
        },
      },
      DashboardResponse: {
        type: "object",
        properties: {
          inventory: {
            type: "object",
            properties: {
              activeProductsCount: { type: "integer" },
              variantsCount: { type: "integer" },
              totalUnitsInStock: { type: "integer" },
              lowStockVariantsCount: { type: "integer" },
              retailStockValueMinor: { type: "integer", format: "int64" },
              costStockValueMinor: { type: "integer", format: "int64", nullable: true },
              potentialGrossProfitMinor: { type: "integer", format: "int64", nullable: true },
            },
          },
          orders: {
            type: "object",
            properties: {
              sales: { type: "object", additionalProperties: { type: "integer" } },
              salesByChannel: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    channel: ref("SalesChannel"),
                    orderCount: { type: "integer" },
                    revenueMinor: { type: "integer", format: "int64" },
                  },
                },
              },
              purchases: { type: "object", additionalProperties: { type: "integer" } },
            },
          },
          lowStockAlerts: { type: "array", items: ref("ProductVariant") },
          stockoutRisks14d: { type: "array", items: { type: "object", additionalProperties: true } },
          recentActivity: { type: "array", items: ref("ActivityLog") },
        },
      },
    },
  },
  paths: {
    // -----------------------------------------------------------------------
    // 1. Health
    // -----------------------------------------------------------------------
    "/health": {
      get: {
        tags: ["Health"],
        summary: "Liveness probe",
        responses: {
          "200": {
            description: "Service is alive",
            content: jsonContent({
              type: "object",
              properties: { status: { type: "string", example: "ok" } },
            }),
          },
        },
      },
    },
    "/ready": {
      get: {
        tags: ["Health"],
        summary: "Database readiness probe",
        responses: {
          "200": {
            description: "PostgreSQL pool is reachable",
            content: jsonContent({
              type: "object",
              properties: { status: { type: "string", example: "ready" } },
            }),
          },
          "503": {
            description: "Database unavailable",
            content: jsonContent({
              type: "object",
              properties: { status: { type: "string", example: "not_ready" } },
            }),
          },
        },
      },
    },

    // -----------------------------------------------------------------------
    // 2. Auth
    // -----------------------------------------------------------------------
    "/auth/register": {
      post: {
        tags: ["Auth"],
        summary: "Step 1: Register account (returns nextStep: VERIFY_EMAIL)",
        description: "Standard onboarding flow is **Register -> Verify Email -> Set Up Workspace (`POST /workspaces`)**. Omitting `workspaceName` returns `workspaces: []` and `nextStep: \"VERIFY_EMAIL\"`. Rate-limited to 20 req/min per IP.",
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            required: ["email", "password", "fullName"],
            properties: {
              email: { type: "string", format: "email" },
              password: { type: "string", minLength: 8, maxLength: 128 },
              fullName: { type: "string", minLength: 2, maxLength: 120 },
              workspaceName: { type: "string", minLength: 2, maxLength: 100 },
              currencyCode: { type: "string", minLength: 3, maxLength: 3, default: "NGN" },
              industry: { type: "string", minLength: 2, maxLength: 80, example: "Retail & ecommerce" },
              country: { type: "string", minLength: 2, maxLength: 80, example: "Nigeria" },
              city: { type: "string", minLength: 2, maxLength: 80, example: "Lagos" },
              timezone: { type: "string", minLength: 2, maxLength: 64, example: "Africa/Lagos", description: "Optional browser-detected IANA timezone fallback (auto-derived from country + city first)" },
            },
          }),
        },
        responses: {
          "201": {
            description: "Account created & verification email dispatched",
            content: jsonContent({
              allOf: [
                ref("AuthResponse"),
                {
                  type: "object",
                  properties: {
                    verificationEmailSent: { type: "boolean", example: true },
                  },
                },
              ],
            }),
          },
          "400": { $ref: "#/components/responses/BadRequest" },
          "409": { $ref: "#/components/responses/Conflict" },
          "429": { $ref: "#/components/responses/TooManyRequests" },
        },
      },
    },
    "/auth/login": {
      post: {
        tags: ["Auth"],
        summary: "Email/password login (timing-safe anti-enumeration)",
        description: "Rate-limited to 15 req/min per IP.",
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            required: ["email", "password"],
            properties: {
              email: { type: "string", format: "email" },
              password: { type: "string" },
            },
          }),
        },
        responses: {
          "200": { description: "Authenticated", content: jsonContent(ref("AuthResponse")) },
          "401": { $ref: "#/components/responses/Unauthorized" },
          "429": { $ref: "#/components/responses/TooManyRequests" },
        },
      },
    },
    "/auth/demo": {
      post: {
        tags: ["Auth"],
        summary: "1-click Live Demo login (auto-seeds Lagos MegaMart workspace)",
        description: "Rate-limited to 30 req/min per IP. Body is optional and defaults to `ADMIN`.",
        requestBody: {
          required: false,
          content: jsonContent({
            type: "object",
            properties: {
              role: { type: "string", enum: ["ADMIN", "MANAGER", "VIEWER"], default: "ADMIN" },
            },
          }),
        },
        responses: {
          "200": {
            description: "Demo session issued",
            content: jsonContent({
              allOf: [
                ref("AuthResponse"),
                {
                  type: "object",
                  properties: {
                    isDemo: { type: "boolean", example: true },
                    activeDemoRole: ref("WorkspaceRole"),
                    demoWorkspaceId: { type: "string", format: "uuid" },
                  },
                },
              ],
            }),
          },
          "403": { description: "Demo mode disabled via ENABLE_DEMO_MODE=false" },
          "429": { $ref: "#/components/responses/TooManyRequests" },
        },
      },
    },
    "/auth/verify-email": {
      post: {
        tags: ["Auth"],
        summary: "Verify user email address with single-use token (24h expiry)",
        description: "Uses `POST` (not `GET`) so corporate email link scanners cannot prematurely consume single-use verification tokens. Rate-limited to 20 req/min per IP.",
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            required: ["token"],
            properties: {
              token: { type: "string", minLength: 20, maxLength: 256 },
            },
          }),
        },
        responses: {
          "200": {
            description: "Email verified",
            content: jsonContent({
              type: "object",
              properties: {
                verified: { type: "boolean", example: true },
                email: { type: "string", format: "email" },
                emailVerifiedAt: { type: "string", format: "date-time" },
                nextStep: ref("OnboardingStep"),
              },
            }),
          },
          "400": { $ref: "#/components/responses/BadRequest" },
          "429": { $ref: "#/components/responses/TooManyRequests" },
        },
      },
    },
    "/auth/resend-verification": {
      post: {
        tags: ["Auth"],
        summary: "Resend verification email (public, anti-enumeration safe)",
        description: "Always returns `200` with a generic message so account existence/verification status cannot be probed. Enforces a 60s per-user cooldown internally.",
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            required: ["email"],
            properties: {
              email: { type: "string", format: "email" },
            },
          }),
        },
        responses: {
          "200": {
            description: "Generic anti-enumeration confirmation",
            content: jsonContent({
              type: "object",
              properties: {
                message: {
                  type: "string",
                  example: "If an unverified account exists for that email, a verification link has been sent.",
                },
              },
            }),
          },
          "400": { $ref: "#/components/responses/BadRequest" },
          "429": { $ref: "#/components/responses/TooManyRequests" },
        },
      },
    },
    "/auth/me": {
      get: {
        tags: ["Auth"],
        summary: "Get current authenticated user & workspaces",
        security: bearerSecurity,
        responses: {
          "200": {
            description: "Profile & memberships",
            content: jsonContent({
              type: "object",
              properties: {
                user: ref("User"),
                workspaces: { type: "array", items: ref("WorkspaceSummary") },
                nextStep: ref("OnboardingStep"),
              },
            }),
          },
          "401": { $ref: "#/components/responses/Unauthorized" },
        },
      },
    },
    "/auth/me/resend-verification": {
      post: {
        tags: ["Auth"],
        summary: "Resend verification email for the currently signed-in user",
        description: "Enforces a 60-second cooldown (`429`) and returns `alreadyVerified: true` if already verified.",
        security: bearerSecurity,
        responses: {
          "200": {
            description: "Dispatched or already verified",
            content: jsonContent({
              type: "object",
              properties: {
                alreadyVerified: { type: "boolean", example: false },
                sent: { type: "boolean", example: true },
                provider: { type: "string", enum: ["resend", "dev-log"] },
                message: { type: "string", example: "Verification email sent." },
              },
            }),
          },
          "401": { $ref: "#/components/responses/Unauthorized" },
          "429": { $ref: "#/components/responses/TooManyRequests" },
          "502": { description: "Resend API provider error" },
        },
      },
    },

    // -----------------------------------------------------------------------
    // 3. Workspaces & RBAC
    // -----------------------------------------------------------------------
    "/workspaces": {
      post: {
        tags: ["Workspaces"],
        summary: "Step 3: Create a new workspace (requires verified email; caller becomes ADMIN)",
        description: "Rejects unverified accounts with `403` and `code: \"EMAIL_NOT_VERIFIED\"`. Automatically derives IANA `timezone` from `country` + `city`.",
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            required: ["name"],
            properties: {
              name: { type: "string", minLength: 2, maxLength: 100 },
              currencyCode: { type: "string", minLength: 3, maxLength: 3, default: "NGN" },
              industry: { type: "string", minLength: 2, maxLength: 80, nullable: true },
              country: { type: "string", minLength: 2, maxLength: 80, nullable: true },
              city: { type: "string", minLength: 2, maxLength: 80, nullable: true },
              timezone: { type: "string", minLength: 2, maxLength: 64, example: "Africa/Lagos", description: "Optional IANA timezone override or fallback (auto-derived from country + city when omitted)" },
              businessEmail: { type: "string", format: "email", nullable: true },
              phone: { type: "string", minLength: 3, maxLength: 40, nullable: true },
              address: { type: "string", minLength: 2, maxLength: 300, nullable: true },
              logoUrl: { type: "string", format: "uri", nullable: true },
              taxId: { type: "string", minLength: 2, maxLength: 64, nullable: true },
            },
          }),
        },
        responses: {
          "201": { description: "Workspace created", content: jsonContent(ref("WorkspaceSummary")) },
          ...standardErrorResponses,
        },
      },
      get: {
        tags: ["Workspaces"],
        summary: "List all workspaces the current user belongs to",
        security: bearerSecurity,
        responses: {
          "200": {
            description: "Workspaces list",
            content: jsonContent({ type: "array", items: ref("WorkspaceSummary") }),
          },
          "401": { $ref: "#/components/responses/Unauthorized" },
        },
      },
    },
    "/workspaces/permissions/catalog": {
      get: {
        tags: ["Workspaces"],
        summary: "List atomic RBAC permission catalog & default role matrices",
        security: bearerSecurity,
        responses: {
          "200": {
            description: "Permission catalog grouped by screen plus role defaults",
            content: jsonContent({
              type: "object",
              properties: {
                permissions: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      key: ref("Permission"),
                      screen: { type: "string", example: "Sales Orders" },
                      action: { type: "string", enum: ["read", "write"] },
                      label: { type: "string", example: "Create & Transition Sales Orders" },
                    },
                  },
                },
                roleDefaults: {
                  type: "object",
                  additionalProperties: {
                    type: "array",
                    items: ref("Permission"),
                  },
                },
              },
            }),
          },
          "401": { $ref: "#/components/responses/Unauthorized" },
        },
      },
    },
    "/workspaces/{workspaceId}": {
      get: {
        tags: ["Workspaces"],
        summary: "Get workspace metadata, caller's myRole & resolved myPermissions",
        security: bearerSecurity,
        parameters: [workspaceIdParam],
        responses: {
          "200": { description: "Workspace details", content: jsonContent(ref("WorkspaceSummary")) },
          ...standardErrorResponses,
        },
      },
      patch: {
        tags: ["Workspaces"],
        summary: "Update workspace profile & settings (`settings:manage`; currencyCode is immutable)",
        security: bearerSecurity,
        parameters: [workspaceIdParam],
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            properties: {
              name: { type: "string", minLength: 2, maxLength: 100 },
              industry: { type: "string", minLength: 2, maxLength: 80, nullable: true },
              country: { type: "string", minLength: 2, maxLength: 80, nullable: true },
              city: { type: "string", minLength: 2, maxLength: 80, nullable: true },
              timezone: { type: "string", minLength: 2, maxLength: 64, example: "Africa/Lagos", description: "Optional IANA timezone override or fallback (auto-derived from country + city when omitted)" },
              businessEmail: { type: "string", format: "email", nullable: true },
              phone: { type: "string", minLength: 3, maxLength: 40, nullable: true },
              address: { type: "string", minLength: 2, maxLength: 300, nullable: true },
              logoUrl: { type: "string", format: "uri", nullable: true },
              taxId: { type: "string", minLength: 2, maxLength: 64, nullable: true },
            },
          }),
        },
        responses: {
          "200": { description: "Updated workspace settings", content: jsonContent(ref("WorkspaceSummary")) },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/members": {
      get: {
        tags: ["Workspaces"],
        summary: "List workspace members & resolved permissions (`team:read`)",
        security: bearerSecurity,
        parameters: [workspaceIdParam],
        responses: {
          "200": {
            description: "Team members",
            content: jsonContent({ type: "array", items: ref("WorkspaceMember") }),
          },
          ...standardErrorResponses,
        },
      },
      post: {
        tags: ["Workspaces"],
        summary: "Invite a team member with optional permissionsOverride (`team:manage`)",
        security: bearerSecurity,
        parameters: [workspaceIdParam],
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            required: ["email"],
            properties: {
              email: { type: "string", format: "email" },
              fullName: { type: "string", minLength: 2, maxLength: 120 },
              role: { type: "string", enum: ["ADMIN", "MANAGER", "VIEWER"], default: "VIEWER" },
              permissionsOverride: ref("PermissionsOverride"),
            },
          }),
        },
        responses: {
          "201": { description: "Member invited", content: jsonContent(ref("WorkspaceMember")) },
          "409": { $ref: "#/components/responses/Conflict" },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/members/{memberId}": {
      patch: {
        tags: ["Workspaces"],
        summary: "Update member role (`team:manage`; protects last ADMIN)",
        security: bearerSecurity,
        parameters: [workspaceIdParam, uuidPathParam("memberId", "Workspace membership UUID.")],
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            required: ["role"],
            properties: { role: ref("WorkspaceRole") },
          }),
        },
        responses: {
          "200": { description: "Role updated", content: jsonContent(ref("WorkspaceMember")) },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/members/{memberId}/permissions": {
      patch: {
        tags: ["Workspaces"],
        summary: "Update per-member grant/revoke permission overrides (`team:manage`; prevents removing last `team:manage`)",
        security: bearerSecurity,
        parameters: [workspaceIdParam, uuidPathParam("memberId", "Workspace membership UUID.")],
        requestBody: {
          required: true,
          content: jsonContent(ref("PermissionsOverride")),
        },
        responses: {
          "200": {
            description: "Updated member override & effective permissions",
            content: jsonContent({
              type: "object",
              properties: {
                memberId: { type: "string", format: "uuid" },
                userId: { type: "string", format: "uuid" },
                role: ref("WorkspaceRole"),
                permissionsOverride: {
                  allOf: [ref("PermissionsOverride")],
                  nullable: true,
                },
                permissions: { type: "array", items: ref("Permission") },
              },
            }),
          },
          ...standardErrorResponses,
        },
      },
    },

    // -----------------------------------------------------------------------
    // 4. Dashboard
    // -----------------------------------------------------------------------
    "/workspaces/{workspaceId}/dashboard": {
      get: {
        tags: ["Dashboard"],
        summary: "Single-trip Dashboard KPIs, low-stock, 14d stockout forecast & activity (VIEWER+)",
        description: "`costStockValueMinor` and `potentialGrossProfitMinor` are `null` for non-`ADMIN` callers.",
        security: bearerSecurity,
        parameters: [workspaceIdParam],
        responses: {
          "200": { description: "Dashboard payload", content: jsonContent(ref("DashboardResponse")) },
          ...standardErrorResponses,
        },
      },
    },

    // -----------------------------------------------------------------------
    // 5. Suppliers
    // -----------------------------------------------------------------------
    "/workspaces/{workspaceId}/suppliers": {
      post: {
        tags: ["Suppliers"],
        summary: "Create a supplier (ADMIN, MANAGER)",
        security: bearerSecurity,
        parameters: [workspaceIdParam],
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            required: ["name"],
            properties: {
              name: { type: "string", minLength: 2, maxLength: 120 },
              contactEmail: { type: "string", format: "email", nullable: true },
              phone: { type: "string", maxLength: 40, nullable: true },
              address: { type: "string", maxLength: 300, nullable: true },
            },
          }),
        },
        responses: {
          "201": { description: "Supplier created", content: jsonContent(ref("Supplier")) },
          ...standardErrorResponses,
        },
      },
      get: {
        tags: ["Suppliers"],
        summary: "List suppliers (VIEWER+)",
        security: bearerSecurity,
        parameters: [workspaceIdParam],
        responses: {
          "200": { description: "Suppliers list", content: jsonContent({ type: "array", items: ref("Supplier") }) },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/suppliers/{supplierId}": {
      patch: {
        tags: ["Suppliers"],
        summary: "Update a supplier (ADMIN, MANAGER)",
        security: bearerSecurity,
        parameters: [workspaceIdParam, uuidPathParam("supplierId", "Supplier UUID.")],
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            properties: {
              name: { type: "string", minLength: 2, maxLength: 120 },
              contactEmail: { type: "string", format: "email", nullable: true },
              phone: { type: "string", maxLength: 40, nullable: true },
              address: { type: "string", maxLength: 300, nullable: true },
            },
          }),
        },
        responses: {
          "200": { description: "Supplier updated", content: jsonContent(ref("Supplier")) },
          ...standardErrorResponses,
        },
      },
    },

    // -----------------------------------------------------------------------
    // 6. Catalog & Bulk CSV
    // -----------------------------------------------------------------------
    "/workspaces/{workspaceId}/products": {
      post: {
        tags: ["Catalog"],
        summary: "Create product with optional inline SKU variants & audited opening stock (ADMIN, MANAGER)",
        security: bearerSecurity,
        parameters: [workspaceIdParam],
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            required: ["name"],
            properties: {
              name: { type: "string", minLength: 2, maxLength: 160 },
              description: { type: "string", maxLength: 1000, nullable: true },
              category: { type: "string", maxLength: 80, nullable: true },
              imageUrl: { type: "string", format: "uri", nullable: true },
              variants: {
                type: "array",
                maxItems: 50,
                items: {
                  type: "object",
                  required: ["sku", "sellingPriceMinor"],
                  properties: {
                    sku: { type: "string", minLength: 2, maxLength: 64 },
                    attributes: { type: "object", additionalProperties: { type: "string" } },
                    costPriceMinor: { type: "integer", minimum: 0, description: "ADMIN only" },
                    sellingPriceMinor: { type: "integer", minimum: 0 },
                    lowStockThreshold: { type: "integer", minimum: 0, default: 5 },
                    initialStock: { type: "integer", minimum: 0, default: 0 },
                  },
                },
              },
            },
          }),
        },
        responses: {
          "201": { description: "Product created", content: jsonContent(ref("Product")) },
          "409": { $ref: "#/components/responses/Conflict" },
          ...standardErrorResponses,
        },
      },
      get: {
        tags: ["Catalog"],
        summary: "List/search paginated products & variants (VIEWER+)",
        security: bearerSecurity,
        parameters: [
          workspaceIdParam,
          { name: "search", in: "query", schema: { type: "string" }, description: "Matches product name, category, or SKU" },
          { name: "category", in: "query", schema: { type: "string" } },
          { name: "includeInactive", in: "query", schema: { type: "string", enum: ["true", "false"], default: "false" } },
          { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 25 } },
          { name: "offset", in: "query", schema: { type: "integer", minimum: 0, default: 0 } },
        ],
        responses: {
          "200": {
            description: "Paginated catalog",
            content: jsonContent({
              type: "object",
              properties: {
                items: { type: "array", items: ref("Product") },
                total: { type: "integer" },
                limit: { type: "integer" },
                offset: { type: "integer" },
              },
            }),
          },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/products/{productId}": {
      get: {
        tags: ["Catalog"],
        summary: "Get a product with its variants (VIEWER+)",
        security: bearerSecurity,
        parameters: [workspaceIdParam, uuidPathParam("productId", "Product UUID.")],
        responses: {
          "200": { description: "Product details", content: jsonContent(ref("Product")) },
          ...standardErrorResponses,
        },
      },
      patch: {
        tags: ["Catalog"],
        summary: "Update or soft-archive a product (ADMIN, MANAGER)",
        security: bearerSecurity,
        parameters: [workspaceIdParam, uuidPathParam("productId", "Product UUID.")],
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            properties: {
              name: { type: "string", minLength: 2, maxLength: 160 },
              description: { type: "string", nullable: true },
              category: { type: "string", nullable: true },
              imageUrl: { type: "string", format: "uri", nullable: true },
              isActive: { type: "boolean" },
            },
          }),
        },
        responses: {
          "200": { description: "Product updated", content: jsonContent(ref("Product")) },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/products/{productId}/variants": {
      post: {
        tags: ["Catalog"],
        summary: "Add a SKU variant to an existing product (ADMIN, MANAGER)",
        security: bearerSecurity,
        parameters: [workspaceIdParam, uuidPathParam("productId", "Product UUID.")],
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            required: ["sku", "sellingPriceMinor"],
            properties: {
              sku: { type: "string" },
              attributes: { type: "object", additionalProperties: { type: "string" } },
              costPriceMinor: { type: "integer", minimum: 0 },
              sellingPriceMinor: { type: "integer", minimum: 0 },
              lowStockThreshold: { type: "integer", minimum: 0, default: 5 },
              initialStock: { type: "integer", minimum: 0, default: 0 },
            },
          }),
        },
        responses: {
          "201": { description: "Variant created", content: jsonContent(ref("ProductVariant")) },
          "409": { $ref: "#/components/responses/Conflict" },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/variants/low-stock": {
      get: {
        tags: ["Catalog"],
        summary: "List active variants where currentStock <= lowStockThreshold (VIEWER+)",
        security: bearerSecurity,
        parameters: [workspaceIdParam],
        responses: {
          "200": {
            description: "Low-stock variants ordered by urgency",
            content: jsonContent({ type: "array", items: ref("ProductVariant") }),
          },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/variants/{variantId}": {
      patch: {
        tags: ["Catalog"],
        summary: "Update SKU metadata or prices (currentStock cannot be mutated here; ADMIN required for costPriceMinor)",
        security: bearerSecurity,
        parameters: [workspaceIdParam, uuidPathParam("variantId", "Product variant UUID.")],
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            properties: {
              sku: { type: "string" },
              attributes: { type: "object", additionalProperties: { type: "string" } },
              costPriceMinor: { type: "integer", minimum: 0, description: "ADMIN only" },
              sellingPriceMinor: { type: "integer", minimum: 0 },
              lowStockThreshold: { type: "integer", minimum: 0 },
            },
          }),
        },
        responses: {
          "200": { description: "Variant updated", content: jsonContent(ref("ProductVariant")) },
          "409": { $ref: "#/components/responses/Conflict" },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/catalog/csv/import": {
      post: {
        tags: ["Catalog"],
        summary: "Bulk CSV import with optional dry-run validation (ADMIN, MANAGER)",
        description: "Required headers: `product_name,sku,selling_price_minor`. Optional: `category,description,cost_price_minor,low_stock_threshold,initial_stock,attr_*`.",
        security: bearerSecurity,
        parameters: [workspaceIdParam],
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            required: ["csvText"],
            properties: {
              csvText: { type: "string", example: "product_name,sku,selling_price_minor,initial_stock\nOxford Shirt,OX-M,1800000,4" },
              dryRun: { type: "boolean", default: false },
            },
          }),
        },
        responses: {
          "200": {
            description: "Import or dry-run report",
            content: jsonContent({
              type: "object",
              properties: {
                dryRun: { type: "boolean" },
                validRowsCount: { type: "integer" },
                importedProductsCount: { type: "integer" },
                importedVariantsCount: { type: "integer" },
                errors: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      rowNumber: { type: "integer" },
                      sku: { type: "string" },
                      message: { type: "string" },
                    },
                  },
                },
              },
            }),
          },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/catalog/csv/export": {
      get: {
        tags: ["Catalog"],
        summary: "Export catalog as formula-injection-safe RFC 4180 CSV (VIEWER+)",
        security: bearerSecurity,
        parameters: [workspaceIdParam],
        responses: {
          "200": {
            description: "CSV file download",
            content: { "text/csv": { schema: { type: "string" } } },
          },
          ...standardErrorResponses,
        },
      },
    },

    // -----------------------------------------------------------------------
    // 7. Uploads
    // -----------------------------------------------------------------------
    "/workspaces/{workspaceId}/uploads/presign": {
      post: {
        tags: ["Uploads"],
        summary: "Get AWS SigV4 presigned PUT URL for S3/R2 or local-direct fallback (ADMIN, MANAGER)",
        security: bearerSecurity,
        parameters: [workspaceIdParam],
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            required: ["contentType"],
            properties: {
              contentType: { type: "string", enum: ["image/png", "image/jpeg", "image/webp"] },
            },
          }),
        },
        responses: {
          "201": { description: "Presigned upload info", content: jsonContent({ type: "object", additionalProperties: true }) },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/uploads/product-image": {
      post: {
        tags: ["Uploads"],
        summary: "Upload binary PNG/JPEG/WebP image (magic-byte verified, blocks SVG XSS; ADMIN, MANAGER)",
        security: bearerSecurity,
        parameters: [workspaceIdParam],
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            required: ["imageBase64"],
            properties: {
              imageBase64: { type: "string", description: "Raw base64 or `data:image/...;base64,...` (max 5 MB decoded)" },
              productId: { type: "string", format: "uuid", description: "Optional product UUID to attach imageUrl immediately" },
            },
          }),
        },
        responses: {
          "201": {
            description: "Image stored",
            content: jsonContent({
              type: "object",
              properties: {
                storage: { type: "string", example: "local" },
                fileName: { type: "string" },
                mimeType: { type: "string", example: "image/png" },
                sizeBytes: { type: "integer" },
                imageUrl: { type: "string", format: "uri" },
                updatedProductId: { type: "string", format: "uuid", nullable: true },
              },
            }),
          },
          ...standardErrorResponses,
        },
      },
    },
    "/uploads/products/{workspaceId}/{fileName}": {
      get: {
        tags: ["Uploads"],
        summary: "Serve verified product image (`nosniff`, `CSP: default-src 'none'`)",
        parameters: [
          workspaceIdParam,
          { name: "fileName", in: "path", required: true, schema: { type: "string" }, example: "550e8400-e29b-41d4-a716-446655440000.png" },
        ],
        responses: {
          "200": {
            description: "Image bytes",
            content: {
              "image/png": { schema: { type: "string", format: "binary" } },
              "image/jpeg": { schema: { type: "string", format: "binary" } },
              "image/webp": { schema: { type: "string", format: "binary" } },
            },
          },
          "400": { $ref: "#/components/responses/BadRequest" },
          "404": { $ref: "#/components/responses/NotFound" },
        },
      },
    },

    // -----------------------------------------------------------------------
    // 8. Stock Ledger
    // -----------------------------------------------------------------------
    "/workspaces/{workspaceId}/ledger/movements": {
      post: {
        tags: ["Stock Ledger"],
        summary: "Record atomic manual IN/OUT/ADJUSTMENT movement (`SELECT ... FOR UPDATE`; ADMIN, MANAGER)",
        description: "`IN` requires positive `quantityDelta`; `OUT` requires negative `quantityDelta`; `ADJUSTMENT` requires any non-zero integer.",
        security: bearerSecurity,
        parameters: [workspaceIdParam],
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            required: ["variantId", "movementType", "quantityDelta"],
            properties: {
              variantId: { type: "string", format: "uuid" },
              movementType: ref("MovementType"),
              quantityDelta: { type: "integer", example: -1 },
              note: { type: "string", maxLength: 500 },
            },
          }),
        },
        responses: {
          "201": {
            description: "Movement recorded atomically",
            content: jsonContent({
              type: "object",
              properties: {
                ledgerEntry: { type: "object", additionalProperties: true },
                stockSummary: {
                  type: "object",
                  properties: {
                    variantId: { type: "string", format: "uuid" },
                    sku: { type: "string" },
                    previousStock: { type: "integer" },
                    currentStock: { type: "integer" },
                    lowStockThreshold: { type: "integer" },
                    isLowStock: { type: "boolean" },
                  },
                },
              },
            }),
          },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/ledger": {
      get: {
        tags: ["Stock Ledger"],
        summary: "List immutable stock ledger with keyset cursor pagination (VIEWER+)",
        security: bearerSecurity,
        parameters: [
          workspaceIdParam,
          { name: "variantId", in: "query", schema: { type: "string", format: "uuid" } },
          { name: "movementType", in: "query", schema: ref("MovementType") },
          { name: "cursor", in: "query", schema: { type: "string" }, description: "Opaque Base64URL cursor from previous page's `nextCursor`" },
          { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 25 } },
        ],
        responses: {
          "200": {
            description: "Cursor-paginated ledger entries",
            content: jsonContent({
              type: "object",
              properties: {
                items: { type: "array", items: ref("StockLedgerEntry") },
                hasMore: { type: "boolean" },
                nextCursor: { type: "string", nullable: true },
              },
            }),
          },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/ledger/csv/export": {
      get: {
        tags: ["Stock Ledger"],
        summary: "Export stock ledger history as CSV (VIEWER+)",
        security: bearerSecurity,
        parameters: [workspaceIdParam],
        responses: {
          "200": {
            description: "CSV download",
            content: { "text/csv": { schema: { type: "string" } } },
          },
          ...standardErrorResponses,
        },
      },
    },

    // -----------------------------------------------------------------------
    // 9. Sales & Purchase Orders + PDFs
    // -----------------------------------------------------------------------
    "/workspaces/{workspaceId}/sales-orders": {
      post: {
        tags: ["Orders"],
        summary: "Create draft Sales Order (ADMIN, MANAGER)",
        security: bearerSecurity,
        parameters: [workspaceIdParam],
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            required: ["partyName", "items"],
            properties: {
              partyName: { type: "string", minLength: 2, maxLength: 140 },
              partyEmail: { type: "string", format: "email", nullable: true },
              channel: { $ref: "#/components/schemas/SalesChannel", default: "DIRECT" },
              notes: { type: "string", maxLength: 1000, nullable: true },
              items: {
                type: "array",
                minItems: 1,
                maxItems: 100,
                items: {
                  type: "object",
                  required: ["variantId", "quantity"],
                  properties: {
                    variantId: { type: "string", format: "uuid" },
                    quantity: { type: "integer", minimum: 1 },
                    unitPriceMinor: { type: "integer", minimum: 0 },
                  },
                },
              },
            },
          }),
        },
        responses: {
          "201": { description: "Draft Sales Order created", content: jsonContent(ref("SalesOrder")) },
          ...standardErrorResponses,
        },
      },
      get: {
        tags: ["Orders"],
        summary: "List Sales Orders (filterable by status & channel; VIEWER+)",
        security: bearerSecurity,
        parameters: [
          workspaceIdParam,
          { name: "status", in: "query", schema: ref("OrderStatus") },
          { name: "channel", in: "query", schema: ref("SalesChannel") },
          { name: "limit", in: "query", schema: { type: "integer", default: 25 } },
          { name: "offset", in: "query", schema: { type: "integer", default: 0 } },
        ],
        responses: {
          "200": {
            description: "Paginated Sales Orders",
            content: jsonContent({
              type: "object",
              properties: {
                items: { type: "array", items: ref("SalesOrder") },
                total: { type: "integer" },
                limit: { type: "integer" },
                offset: { type: "integer" },
              },
            }),
          },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/sales-orders/{orderId}": {
      get: {
        tags: ["Orders"],
        summary: "Get Sales Order details & line items (VIEWER+)",
        security: bearerSecurity,
        parameters: [workspaceIdParam, uuidPathParam("orderId", "Sales Order UUID.")],
        responses: {
          "200": { description: "Sales Order", content: jsonContent(ref("SalesOrder")) },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/sales-orders/{orderId}/status": {
      post: {
        tags: ["Orders"],
        summary: "Transition Sales Order status (ADMIN, MANAGER)",
        description: "`DRAFT -> CONFIRMED` deducts (`OUT`) stock immediately. `CONFIRMED -> CANCELLED` creates compensating (`IN`) reversal entries.",
        security: bearerSecurity,
        parameters: [workspaceIdParam, uuidPathParam("orderId", "Sales Order UUID.")],
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            required: ["status"],
            properties: {
              status: { type: "string", enum: ["CONFIRMED", "FULFILLED", "CANCELLED"] },
              note: { type: "string", maxLength: 500 },
            },
          }),
        },
        responses: {
          "200": { description: "Updated Sales Order", content: jsonContent(ref("SalesOrder")) },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/sales-orders/{orderId}/invoice.pdf": {
      get: {
        tags: ["Orders"],
        summary: "Download branded A4 PDF 1.4 Sales Invoice (VIEWER+)",
        security: bearerSecurity,
        parameters: [workspaceIdParam, uuidPathParam("orderId", "Sales Order UUID.")],
        responses: {
          "200": {
            description: "Binary PDF document",
            content: { "application/pdf": { schema: { type: "string", format: "binary" } } },
          },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/purchase-orders": {
      post: {
        tags: ["Orders"],
        summary: "Create draft Purchase Order (ADMIN, MANAGER)",
        security: bearerSecurity,
        parameters: [workspaceIdParam],
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            required: ["supplierId", "items"],
            properties: {
              supplierId: { type: "string", format: "uuid" },
              notes: { type: "string", maxLength: 1000, nullable: true },
              items: {
                type: "array",
                minItems: 1,
                maxItems: 100,
                items: {
                  type: "object",
                  required: ["variantId", "quantity"],
                  properties: {
                    variantId: { type: "string", format: "uuid" },
                    quantity: { type: "integer", minimum: 1 },
                    unitPriceMinor: { type: "integer", minimum: 0 },
                  },
                },
              },
            },
          }),
        },
        responses: {
          "201": { description: "Draft Purchase Order created", content: jsonContent(ref("PurchaseOrder")) },
          ...standardErrorResponses,
        },
      },
      get: {
        tags: ["Orders"],
        summary: "List Purchase Orders (ADMIN, MANAGER only — protects supplier costs)",
        security: bearerSecurity,
        parameters: [
          workspaceIdParam,
          { name: "status", in: "query", schema: ref("OrderStatus") },
          { name: "limit", in: "query", schema: { type: "integer", default: 25 } },
          { name: "offset", in: "query", schema: { type: "integer", default: 0 } },
        ],
        responses: {
          "200": {
            description: "Paginated Purchase Orders",
            content: jsonContent({
              type: "object",
              properties: {
                items: { type: "array", items: ref("PurchaseOrder") },
                total: { type: "integer" },
                limit: { type: "integer" },
                offset: { type: "integer" },
              },
            }),
          },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/purchase-orders/{orderId}": {
      get: {
        tags: ["Orders"],
        summary: "Get Purchase Order details & supplier info (ADMIN, MANAGER)",
        security: bearerSecurity,
        parameters: [workspaceIdParam, uuidPathParam("orderId", "Purchase Order UUID.")],
        responses: {
          "200": { description: "Purchase Order", content: jsonContent(ref("PurchaseOrder")) },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/purchase-orders/{orderId}/status": {
      post: {
        tags: ["Orders"],
        summary: "Transition Purchase Order status (ADMIN, MANAGER)",
        description: "`DRAFT -> CONFIRMED` does NOT change stock (in transit). `CONFIRMED -> FULFILLED` adds (`IN`) stock on receipt.",
        security: bearerSecurity,
        parameters: [workspaceIdParam, uuidPathParam("orderId", "Purchase Order UUID.")],
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            required: ["status"],
            properties: {
              status: { type: "string", enum: ["CONFIRMED", "FULFILLED", "CANCELLED"] },
              note: { type: "string", maxLength: 500 },
            },
          }),
        },
        responses: {
          "200": { description: "Updated Purchase Order", content: jsonContent(ref("PurchaseOrder")) },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/purchase-orders/{orderId}/purchase-order.pdf": {
      get: {
        tags: ["Orders"],
        summary: "Download branded A4 PDF 1.4 Purchase Order (ADMIN, MANAGER)",
        security: bearerSecurity,
        parameters: [workspaceIdParam, uuidPathParam("orderId", "Purchase Order UUID.")],
        responses: {
          "200": {
            description: "Binary PDF document",
            content: { "application/pdf": { schema: { type: "string", format: "binary" } } },
          },
          ...standardErrorResponses,
        },
      },
    },

    // -----------------------------------------------------------------------
    // 10. Webhooks & Activity
    // -----------------------------------------------------------------------
    "/workspaces/{workspaceId}/webhooks/secret": {
      post: {
        tags: ["Webhooks & Activity"],
        summary: "Generate or rotate workspace POS webhook HMAC signing secret (ADMIN only)",
        security: bearerSecurity,
        parameters: [workspaceIdParam],
        responses: {
          "201": {
            description: "New signing secret",
            content: jsonContent({
              type: "object",
              properties: {
                workspaceId: { type: "string", format: "uuid" },
                webhookSecret: { type: "string", example: "whsec_..." },
                signatureHeader: { type: "string", example: "x-stockflow-signature" },
                signatureFormat: { type: "string" },
              },
            }),
          },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/activity": {
      get: {
        tags: ["Webhooks & Activity"],
        summary: "List live workspace activity feed & automated LOW_STOCK_ALERT events (VIEWER+)",
        security: bearerSecurity,
        parameters: [
          workspaceIdParam,
          { name: "eventType", in: "query", schema: { type: "string" }, example: "LOW_STOCK_ALERT" },
          { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 30 } },
        ],
        responses: {
          "200": {
            description: "Activity events",
            content: jsonContent({ type: "array", items: ref("ActivityLog") }),
          },
          ...standardErrorResponses,
        },
      },
    },
    "/webhooks/workspaces/{workspaceId}/pos": {
      post: {
        tags: ["Webhooks & Activity"],
        summary: "Ingest HMAC-verified, idempotent external POS / barcode scan event",
        description: "Duplicate `eventId` retries return `status: \"duplicate_ignored\"` without double-deducting stock.",
        security: [{ WebhookHmacAuth: [] }],
        parameters: [workspaceIdParam],
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            required: ["eventId", "eventType", "sku", "quantity"],
            properties: {
              eventId: { type: "string", example: "pos_sale_001" },
              eventType: { type: "string", enum: ["POS_SALE", "POS_RETURN", "BARCODE_RESTOCK"] },
              sku: { type: "string", example: "USBC-65W-BLK" },
              quantity: { type: "integer", minimum: 1, example: 1 },
              note: { type: "string" },
            },
          }),
        },
        responses: {
          "200": {
            description: "Processed or duplicate ignored",
            content: jsonContent({
              type: "object",
              properties: {
                status: { type: "string", enum: ["processed", "duplicate_ignored"] },
                eventId: { type: "string" },
              },
            }),
          },
          ...standardErrorResponses,
        },
      },
    },

    // -----------------------------------------------------------------------
    // 11. AI Co-Pilot
    // -----------------------------------------------------------------------
    "/workspaces/{workspaceId}/copilot/suggestions": {
      get: {
        tags: ["AI Co-Pilot"],
        summary: "Get starter natural-language prompt suggestions (VIEWER+)",
        security: bearerSecurity,
        parameters: [workspaceIdParam],
        responses: {
          "200": {
            description: "Prompt suggestions",
            content: jsonContent({
              type: "object",
              properties: {
                suggestions: { type: "array", items: { type: "string" } },
              },
            }),
          },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/copilot/documents": {
      post: {
        tags: ["AI Co-Pilot"],
        summary: "Upload & chunk supplier PDF/text into pgvector embeddings (ADMIN, MANAGER)",
        security: bearerSecurity,
        parameters: [workspaceIdParam],
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            required: ["fileName"],
            properties: {
              fileName: { type: "string", example: "supplier-q1-2027.pdf" },
              contentText: { type: "string", description: "Direct text (provide this or pdfBase64)" },
              pdfBase64: { type: "string", description: "Base64-encoded binary PDF (FlateDecode supported)" },
              supplierName: { type: "string" },
              effectiveDate: { type: "string" },
            },
          }),
        },
        responses: {
          "201": {
            description: "Document indexed",
            content: jsonContent({
              type: "object",
              properties: {
                fileName: { type: "string" },
                chunkCount: { type: "integer" },
                embeddingProvider: { type: "string", enum: ["openai", "local-hash-1536"] },
                preview: { type: "string" },
              },
            }),
          },
          ...standardErrorResponses,
        },
      },
      get: {
        tags: ["AI Co-Pilot"],
        summary: "List indexed documents in workspace (VIEWER+)",
        security: bearerSecurity,
        parameters: [workspaceIdParam],
        responses: {
          "200": {
            description: "Indexed documents",
            content: jsonContent({
              type: "array",
              items: {
                type: "object",
                properties: {
                  fileName: { type: "string" },
                  chunkCount: { type: "integer" },
                  uploadedAt: { type: "string", format: "date-time" },
                },
              },
            }),
          },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/copilot/documents/{fileName}": {
      delete: {
        tags: ["AI Co-Pilot"],
        summary: "Delete a document and all its pgvector chunks (ADMIN, MANAGER)",
        security: bearerSecurity,
        parameters: [
          workspaceIdParam,
          { name: "fileName", in: "path", required: true, schema: { type: "string" }, description: "URL-encoded document file name" },
        ],
        responses: {
          "200": {
            description: "Document removed",
            content: jsonContent({
              type: "object",
              properties: {
                fileName: { type: "string" },
                deletedChunks: { type: "integer" },
              },
            }),
          },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/copilot/chat": {
      post: {
        tags: ["AI Co-Pilot"],
        summary: "Query AI Co-Pilot (JSON response with citations & 14d SQL insights; VIEWER+)",
        description: "Rate-limited to 30 req/min per user. Cost prices are redacted before reaching the LLM for non-`ADMIN` staff.",
        security: bearerSecurity,
        parameters: [workspaceIdParam],
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            required: ["question"],
            properties: {
              question: { type: "string", minLength: 3, maxLength: 2000 },
              topK: { type: "integer", minimum: 1, maximum: 12, default: 4 },
              horizonDays: { type: "integer", minimum: 1, maximum: 90, default: 14 },
            },
          }),
        },
        responses: {
          "200": { description: "Grounded RAG answer", content: jsonContent(ref("CopilotChatResponse")) },
          "429": { $ref: "#/components/responses/TooManyRequests" },
          ...standardErrorResponses,
        },
      },
    },
    "/workspaces/{workspaceId}/copilot/chat/stream": {
      post: {
        tags: ["AI Co-Pilot"],
        summary: "Stream AI Co-Pilot answer over SSE (`event: meta`, `delta`, `done`; VIEWER+)",
        description: "Consume with `fetch()` + `ReadableStream` (not native `EventSource`, which cannot send `POST` + `Authorization`).",
        security: bearerSecurity,
        parameters: [workspaceIdParam],
        requestBody: {
          required: true,
          content: jsonContent({
            type: "object",
            required: ["question"],
            properties: {
              question: { type: "string", minLength: 3, maxLength: 2000 },
              topK: { type: "integer", minimum: 1, maximum: 12, default: 4 },
              horizonDays: { type: "integer", minimum: 1, maximum: 90, default: 14 },
            },
          }),
        },
        responses: {
          "200": {
            description: "Server-Sent Events stream (`meta` -> `delta`* -> `done`)",
            content: { "text/event-stream": { schema: { type: "string" } } },
          },
          "429": { $ref: "#/components/responses/TooManyRequests" },
          ...standardErrorResponses,
        },
      },
    },
  },
} as const;
