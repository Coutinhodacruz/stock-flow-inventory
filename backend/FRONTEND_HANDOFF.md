# StockPulse Frontend Handoff & Integration Guide (For Dominic)

> **Brand Update:** We're renaming the product from the placeholder *StockFlow* to **StockPulse** (to avoid colliding with `stockflowsystems.com`). When updating your frontend branch, please swap user-facing UI brand copy, `<title>`, and logo text to **StockPulse**. Repo/package names (`@stockflow/*`) stay unchanged so lockfiles don't break.

Welcome to the StockPulse backend API! Everything you need to wire up the **Next.js 15 + TanStack Query/Table + `react-hook-form` + shadcn/ui** frontend is documented here with copy-paste TypeScript snippets and exact JSON shapes matching the live NestJS controllers.

> **Related Docs:**
> - **Interactive Swagger UI:** `http://localhost:4000/docs` (live "Try it out" console once `npm run dev` is running)
> - **OpenAPI 3.0.3 Spec:** `http://localhost:4000/openapi.json` (import into Postman, Insomnia, or generate TS types with `npx openapi-typescript http://localhost:4000/openapi.json`)
> - [backend/README.md](./README.md) — Architecture overview, scripts, and concise endpoint table
> - [backend/ARCHITECTURE_AND_SECURITY.md](./ARCHITECTURE_AND_SECURITY.md) — ERD, UML Class/Use-Case diagrams, tradeoffs, and security audit

---

## 1. 60-Second Local Backend Setup

1. **Start PostgreSQL 16 (`pgvector`)** from the repo root (mapped to host port **`5433`** so it doesn't collide with local macOS Postgres on `5432`):
   ```bash
   docker compose up -d
   ```
2. **Migrate, seed the Live Demo workspace, and start the NestJS API** (`http://localhost:4000`):
   ```bash
   cd backend
   npm run db:migrate
   npm run db:seed
   npm run dev
   ```
3. **Verify readiness:**
   ```bash
   curl http://localhost:4000/ready
   # -> {"status":"ready"}
   ```
4. **Environment variables:**
   - In `frontend/.env.local`, add:
     ```env
     NEXT_PUBLIC_API_URL=http://localhost:4000
     ```
   - Backend CORS allows `FRONTEND_URL` (defaults to `http://localhost:3000`) with `credentials: true`.

---

## 2. Authentication & 1-Click Live Demo

All workspace routes require **`Authorization: Bearer <accessToken>`**.

### Day-1 Shortcut: 1-Click Demo Login (`POST /auth/demo`)
You don't need to build a signup form first—call `POST /auth/demo` with an optional RBAC persona (`"ADMIN"`, `"MANAGER"`, or `"VIEWER"`) to get a valid JWT and the pre-seeded **"Lagos MegaMart & Tech Hub"** workspace immediately (3 products, 5 SKU variants, 2 suppliers, fulfilled PO + Sales Orders, manual stock shrinkage adjustment, and 2 `pgvector` supplier price-list PDFs).

```json
// POST /auth/demo
// Request (body optional — defaults to ADMIN)
{ "role": "ADMIN" }

// 200 OK Response
{
  "isDemo": true,
  "activeDemoRole": "ADMIN",
  "demoWorkspaceId": "d9a6f1b2-...",
  "accessToken": "eyJhbGciOiJIUzI1NiIs...",
  "user": {
    "id": "u-1...",
    "email": "demo.admin@stockpulse.app",
    "fullName": "Esther Founder (Demo Admin)",
    "avatarUrl": null
  },
  "workspaces": [
    {
      "id": "d9a6f1b2-...",
      "name": "Lagos MegaMart & Tech Hub (StockPulse Demo)",
      "slug": "lagos-megamart-demo",
      "currencyCode": "NGN",
      "subscriptionTier": "PRO",
      "role": "ADMIN",
      "joinedAt": "2027-01-01T10:00:00.000Z"
    }
  ]
}
```

### Standard Auth & 3-Step Onboarding Flow

StockPulse enforces this exact sequence (returned on `/auth/register`, `/auth/login`, `/auth/verify-email`, and `/auth/me` as **`nextStep`**):

1. **Step 1 — Register (`POST /auth/register`, omit `workspaceName`):** Returns `{ accessToken, user, workspaces: [], verificationEmailSent, nextStep: "VERIFY_EMAIL" }`. Route the user to a **"Check your email"** screen.
2. **Step 2 — Verify Email (`POST /auth/verify-email` with `{ token }`):** Returns `{ verified: true, email, emailVerifiedAt, nextStep: "CREATE_WORKSPACE" }`. Route the user to **`/onboarding`** (Set Up Workspace).
3. **Step 3 — Set Up Workspace (`POST /workspaces`):** Calling this before email verification returns **`403 Forbidden`** with `{ code: "EMAIL_NOT_VERIFIED" }`. Once verified, submitting `{ name, currencyCode, industry, country, city }` creates the workspace, auto-derives IANA `timezone`, and moves the user to **`/dashboard`**.

| Endpoint | Request Body | Success Response |
| --- | --- | --- |
| `POST /auth/register` | `{ email, password (min 8), fullName, workspaceName?, currencyCode? ("NGN" \| "USD"), industry?, country?, city?, timezone? }` | `201` `{ accessToken, user, workspaces, verificationEmailSent, nextStep }` *(omit `workspaceName` to defer workspace setup until after verification)* |
| `POST /auth/login` | `{ email, password }` | `200` `{ accessToken, user, workspaces, nextStep }` *(returns `403` when `REQUIRE_EMAIL_VERIFICATION=true` and email is unverified)* |
| `POST /auth/verify-email` | `{ token }` | `200` `{ verified: true, email, emailVerifiedAt, nextStep }` *(single-use, 24h TTL)* |
| `POST /auth/resend-verification` | `{ email }` | `200` `{ message }` *(anti-enumeration safe; 60s cooldown enforced internally)* |
| `POST /auth/me/resend-verification` | *(Bearer token)* | `200` `{ alreadyVerified, sent, provider?, message }` *(or `429` during 60s cooldown)* |
| `GET /auth/me` | *(Bearer token)* | `200` `{ user, workspaces, nextStep }` *(includes `user.emailVerified` and `user.emailVerifiedAt`)* |

> **Why `POST /auth/verify-email` instead of `GET`?**
> Email security gateways and link previewers often pre-fetch `GET` links automatically, which would consume a single-use token before the user clicks it. Your Next.js page at **`/verify-email?token=<rawToken>`** should read the query param and submit it with `POST /auth/verify-email` (`{ token }`).

### Reusable `apiFetch()` Helper (`frontend/src/lib/api.ts`)
```ts
const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public fieldErrors: Array<{ path: string; message: string }> = [],
    public retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string } = {},
): Promise<T> {
  const { token, headers, ...rest } = options;
  const res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers: {
      ...(rest.body && !(rest.body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(
      res.status,
      body.message ?? `Request failed (${res.status})`,
      Array.isArray(body.errors) ? body.errors : [],
      body.retryAfterSeconds,
    );
  }

  return res.json() as Promise<T>;
}
```

---

## 3. Shared Types & Minor-Unit Money Rules (`@stockflow/shared`)

All prices and totals in StockFlow are **integer minor units** (`BIGINT` — **kobo** for `NGN`, **cents** for `USD`), never floating-point decimals.
- `₦18,500.00` is sent and received as **`1850000`**.
- `\$29.00` is sent and received as **`2900`**.

Import shared enums, DTO interfaces, state-machine maps, and currency helpers directly from `@stockflow/shared` (`packages/shared/src/index.ts`):

```ts
import {
  ALLOWED_ORDER_TRANSITIONS,
  formatMinorMoney,
  fromMinorUnits,
  toMinorUnits,
  type CopilotCitationDto,
  type ProductDto,
  type ProductVariantDto,
  type StockLedgerEntryDto,
  type WorkspaceRole,
} from "@stockflow/shared";

// Form submit -> API payload
const sellingPriceMinor = toMinorUnits(Number(formValues.sellingPriceMajor)); // 18500 -> 1850000

// API response -> UI display
const label = formatMinorMoney(variant.sellingPriceMinor, workspace.currencyCode); // "₦18,500.00"
const inputDefault = fromMinorUnits(variant.sellingPriceMinor); // 18500

// Allowed next status buttons for an Order badge
const nextActions = ALLOWED_ORDER_TRANSITIONS[order.status]; // DRAFT -> ["CONFIRMED", "CANCELLED"]
```

---

## 4. Screen-by-Screen Integration Blueprints

### A. App Shell, Workspace Switcher & Team RBAC Modal

| Method | Endpoint | Permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/workspaces` | Any auth | Populate workspace switcher (each workspace includes `permissions: Permission[]`) |
| `POST` | `/workspaces` | Any auth | `{ name, currencyCode?: "NGN" \| "USD", industry?, country?, city?, timezone?, businessEmail?, phone?, address?, logoUrl?, taxId? }` — matches `/onboarding`; server auto-derives IANA `timezone` from `country` + `city` (tip: pass `Intl.DateTimeFormat().resolvedOptions().timeZone` as an optional fallback for small towns) |
| `GET` | `/workspaces/permissions/catalog` | Any auth | Full 22-permission screen catalog + `roleDefaults` matrix for building the Team Access checkboxes |
| `GET` | `/workspaces/:workspaceId` | Member | Workspace metadata + profile fields + `timezone` + `myRole` + resolved `myPermissions: Permission[]` |
| `PATCH` | `/workspaces/:workspaceId` | `settings:manage` | Update `{ name?, industry?, country?, city?, timezone?, businessEmail?, phone?, address?, logoUrl?, taxId? }` *(automatically recomputes `timezone` when `country` or `city` changes unless `timezone` is explicitly passed; prints address/location/phone/tax ID on PDF Invoices & POs; `currencyCode` is locked after creation)* |
| `GET` | `/workspaces/:workspaceId/members` | `team:read` | Team list (`memberId, userId, email, fullName, role, permissionsOverride, permissions, hasActivatedAccount`) |
| `POST` | `/workspaces/:workspaceId/members` | `team:manage` | Invite `{ email, fullName?, role, permissionsOverride?: { grant?, revoke? } }` |
| `PATCH` | `/workspaces/:workspaceId/members/:memberId` | `team:manage` | Update `{ role }` (backend blocks demoting last `ADMIN` with `400`) |
| `PATCH` | `/workspaces/:workspaceId/members/:memberId/permissions` | `team:manage` | Update per-member `{ grant?: Permission[], revoke?: Permission[] }` (blocks removing last `team:manage` with `400`) |

**Screen-Gating Helper (`usePermissions()` / `can()`)**

Effective permissions are always computed server-side as:
`roleDefaults[role] + permissionsOverride.grant - permissionsOverride.revoke`

Never check `role === "ADMIN"` directly in React — gate sidebar links, routes, columns, and action buttons using `myPermissions`:

```ts
import type { Permission } from "@stockflow/shared";

export function usePermissions(myPermissions: ReadonlyArray<Permission> = []) {
  const permSet = new Set<Permission>(myPermissions);
  return {
    permissions: myPermissions,
    can: (permission: Permission) => permSet.has(permission),
    canAny: (...list: Permission[]) => list.some((p) => permSet.has(p)),
  };
}

// Sidebar / Route Guards
// - Dashboard:       can("dashboard:read")
// - Inventory:       can("products:read")    | Add/Edit: can("products:write")  | CSV Import: can("catalog:import")
// - Costs & Margins: can("margins:read")     | Edit Cost: can("margins:write")
// - Stock Ledger:    can("ledger:read")      | Adjust:    can("ledger:adjust")
// - Sales Orders:    can("sales_orders:read")| Create/Status: can("sales_orders:write")
// - Purchase Orders: can("purchase_orders:read") | Create/Status: can("purchase_orders:write")
// - Suppliers:       can("suppliers:read")   | Add/Edit:  can("suppliers:write")
// - Activity Feed:   can("activity:read")
// - AI Co-Pilot:     can("copilot:use")      | Docs:      can("copilot:documents:write")
// - Team & Access:   can("team:read")        | Invite/Edit Overrides: can("team:manage")
// - Settings:        can("settings:read")    | Edit:      can("settings:manage")
// - POS Webhooks:    can("webhooks:manage")
```

**Default Permission Matrix by Role (before per-member overrides)**

| UI Element / Route | `ADMIN` | `MANAGER` | `VIEWER` |
| --- | :---: | :---: | :---: |
| Catalog, Low-Stock, Ledger History, Activity Feed | Read / Write | Read / Write | Read only |
| Cost Price & Profit Margin columns (`margins:read` / `margins:write`) | Visible / Editable | **Hidden (`null` from API)** | **Hidden (`null` from API)** |
| Dashboard Cost Value & Gross Profit cards (`margins:read`) | Visible | **Hidden (`null` from API)** | **Hidden (`null` from API)** |
| Create/Confirm/Fulfill Sales Orders (`sales_orders:write`) | Yes | Yes | View & PDF only |
| Purchase Orders tab & PO PDF download (`purchase_orders:read` / `write`) | Yes | Yes | **Hidden (`403` from API)** |
| Manual Stock Adjustment, CSV Import, Image Upload, PDF Doc Upload | Yes | Yes | Hidden |
| Team List (`team:read`) | Yes | Read only | **Hidden (`403` from API)** |
| Team Invites, Overrides & POS Webhook Secret Rotation (`team:manage`, `webhooks:manage`) | Yes | Hidden | Hidden |
| AI Inventory Co-Pilot Chat (`copilot:use`) | Yes | Yes | Yes *(cost redacted automatically)* |

---

### B. Dashboard Overview (`GET /workspaces/:workspaceId/dashboard`)

Single parallel SQL round-trip designed for fast initial dashboard load:

```json
{
  "inventory": {
    "activeProductsCount": 3,
    "variantsCount": 5,
    "totalUnitsInStock": 48,
    "lowStockVariantsCount": 2,
    "retailStockValueMinor": 88800000,
    "costStockValueMinor": 51840000,        // null for MANAGER / VIEWER
    "potentialGrossProfitMinor": 36960000   // null for MANAGER / VIEWER
  },
  "orders": {
    "sales": {
      "draftCount": 0,
      "confirmedCount": 1,
      "fulfilledCount": 1,
      "cancelledCount": 0,
      "confirmedRevenueMinor": 12250000,
      "fulfilledRevenueMinor": 40300000
    },
    "salesByChannel": [
      { "channel": "WHATSAPP", "orderCount": 1, "revenueMinor": 40300000 },
      { "channel": "INSTAGRAM", "orderCount": 1, "revenueMinor": 12250000 }
    ],
    "purchases": {
      "draftCount": 0,
      "confirmedCount": 0,
      "fulfilledCount": 1,
      "cancelledCount": 0
    }
  },
  "lowStockAlerts": [
    {
      "productName": "65W GaN Fast USB-C Charger",
      "id": "v-1...",
      "sku": "USBC-65W-BLK",
      "currentStock": 4,
      "lowStockThreshold": 6,
      "isLowStock": true,
      "costPriceMinor": 1080000, // null for non-ADMIN
      "sellingPriceMinor": 1850000,
      "unitMarginMinor": 770000  // null for non-ADMIN
    }
  ],
  "stockoutRisks14d": [
    {
      "variantId": "v-1...",
      "sku": "USBC-65W-BLK",
      "productName": "65W GaN Fast USB-C Charger",
      "currentStock": 4,
      "lowStockThreshold": 6,
      "soldInLookback": 14,
      "dailySalesVelocity": 14,
      "estimatedDaysRemaining": 0.3,
      "willRunOutWithinHorizon": true,
      "recommendedReorderQty": 192
    }
  ],
  "recentActivity": [
    {
      "id": "act-1...",
      "eventType": "LOW_STOCK_ALERT",
      "summary": "Low stock alert: SKU USBC-65W-BLK dropped to 4 unit(s)...",
      "actorName": "Esther Founder (Demo Admin)",
      "createdAt": "2027-01-01T10:05:00.000Z"
    }
  ]
}
```

---

### C. SKU Catalog Table, Variant Drawer, Product Image Upload & Bulk CSV

- **List Catalog:** `GET /workspaces/:workspaceId/products?search=&category=&includeInactive=false&limit=25&offset=0`
  - Returns `{ items: ProductDto[], total, limit, offset }`.
- **Create Product (+ inline variants & audited opening stock):**
  ```json
  // POST /workspaces/:workspaceId/products (ADMIN, MANAGER)
  {
    "name": "Ankara Wrap Dress",
    "category": "Fashion",
    "description": "Hand-dyed wrap dress",
    "imageUrl": "https://...",
    "variants": [
      {
        "sku": "ANKARA-M",
        "attributes": { "size": "M", "color": "Indigo" },
        "costPriceMinor": 850000,     // Omit or 0 for MANAGER!
        "sellingPriceMinor": 1500000,
        "lowStockThreshold": 5,
        "initialStock": 10            // Automatically creates an opening IN ledger entry
      }
    ]
  }
  ```
- **Update Variant (`PATCH /workspaces/:workspaceId/variants/:variantId`):**
  - **Gotcha:** `currentStock` is **intentionally not accepted** here—always route stock changes through the Stock Adjustment modal (`POST /ledger/movements`).
- **Archive Product:** `PATCH /workspaces/:workspaceId/products/:productId` with `{ "isActive": false }`.
- **Low-Stock Dedicated Filter:** `GET /workspaces/:workspaceId/variants/low-stock`.
- **Product Image Upload (`POST /workspaces/:workspaceId/uploads/product-image`):**
  - Only genuine **PNG, JPEG, or WebP** binary images (max **5 MB**; SVGs are rejected by magic-byte inspection).
  - Pass optional `productId` to automatically attach the returned `imageUrl` to the product.
  ```ts
  async function uploadProductImage(
    workspaceId: string,
    token: string,
    file: File,
    productId?: string,
  ) {
    const imageBase64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result)); // data:image/png;base64,...
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

    return apiFetch<{
      storage: "local";
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      imageUrl: string;
      updatedProductId: string | null;
    }>(`/workspaces/${workspaceId}/uploads/product-image`, {
      method: "POST",
      token,
      body: JSON.stringify({ imageBase64, productId }),
    });
  }
  ```
- **Bulk CSV Import (`POST /workspaces/:workspaceId/catalog/csv/import`):**
  - Send `{ csvText, dryRun: true }` first to preview row validation errors (`{ dryRun, validRowsCount, errors: [{ rowNumber, sku, message }] }`), then `{ csvText, dryRun: false }` to commit atomically.
  - Required headers: `product_name,sku,selling_price_minor`.
  - Optional headers: `category,description,cost_price_minor,low_stock_threshold,initial_stock`, plus any `attr_*` columns (e.g. `attr_size,attr_color`) which map into `attributes` JSONB.
- **CSV Exports:** `GET /workspaces/:workspaceId/catalog/csv/export` and `GET /workspaces/:workspaceId/ledger/csv/export` — download via authenticated `fetch()` + `Blob` (same pattern as PDFs below).

---

### D. Immutable Stock Ledger & Manual Adjustment Modal

- **Keyset (Cursor) Pagination with TanStack `useInfiniteQuery`:**
  ```ts
  import { useInfiniteQuery } from "@tanstack/react-query";

  interface LedgerPage {
    items: StockLedgerEntryDto[];
    hasMore: boolean;
    nextCursor: string | null;
  }

  export function useStockLedger(
    workspaceId: string,
    token: string,
    filters: { variantId?: string; movementType?: "IN" | "OUT" | "ADJUSTMENT" } = {},
  ) {
    return useInfiniteQuery({
      queryKey: ["ledger", workspaceId, filters],
      initialPageParam: undefined as string | undefined,
      queryFn: ({ pageParam }) => {
        const params = new URLSearchParams({ limit: "25" });
        if (pageParam) params.set("cursor", pageParam);
        if (filters.variantId) params.set("variantId", filters.variantId);
        if (filters.movementType) params.set("movementType", filters.movementType);
        return apiFetch<LedgerPage>(
          `/workspaces/${workspaceId}/ledger?${params.toString()}`,
          { token },
        );
      },
      getNextPageParam: (lastPage) =>
        lastPage.hasMore ? (lastPage.nextCursor ?? undefined) : undefined,
    });
  }
  ```
- **Manual Adjustment (`POST /workspaces/:workspaceId/ledger/movements`, `ADMIN` / `MANAGER`):**
  - **Signed `quantityDelta` rules:**
    - `movementType: "IN"` → `quantityDelta` **must be positive** (e.g. `10`)
    - `movementType: "OUT"` → `quantityDelta` **must be negative** (e.g. `-5`)
    - `movementType: "ADJUSTMENT"` → any non-zero integer (e.g. `-1` shrinkage, `+2` count correction)
  ```json
  {
    "variantId": "v-1...",
    "movementType": "ADJUSTMENT",
    "quantityDelta": -1,
    "note": "Physical count: 1 damaged display unit"
  }
  ```

---

### E. Sales Orders, Purchase Orders & One-Click PDF Viewer

**Note the asymmetric stock timing (show helpful helper copy in the status confirmation dialog):**
- **Sales Orders (`/sales-orders`):**
  - Create payload: `{ partyName, partyEmail?, channel?: "DIRECT" | "WHATSAPP" | "INSTAGRAM" | "TIKTOK" | "WALK_IN" | "OTHER", notes?, items: [{ variantId, quantity, unitPriceMinor? }] }` *(unitPrice defaults to `sellingPriceMinor`; `channel` defaults to `"DIRECT"` and is filterable via `GET /sales-orders?channel=WHATSAPP`)*.
  - `DRAFT → CONFIRMED` **deducts (`OUT`) stock immediately** (reserves goods).
  - `CONFIRMED → FULFILLED` marks delivered *(0 extra deduction)*.
  - `CONFIRMED → CANCELLED` **reverses (`IN`) stock back** into inventory automatically.
- **Purchase Orders (`/purchase-orders` — `ADMIN` & `MANAGER` only):**
  - Create payload: `{ supplierId, notes?, items: [{ variantId, quantity, unitPriceMinor? }] }` *(unitPrice defaults to `costPriceMinor`)*.
  - `DRAFT → CONFIRMED` marks sent to supplier *(0 stock change — still in transit)*.
  - `CONFIRMED → FULFILLED` **adds (`IN`) stock** to inventory upon physical delivery.
- **Status Transition Endpoint:** `POST /workspaces/:workspaceId/sales-orders/:orderId/status` (or `purchase-orders`) with `{ "status": "CONFIRMED" | "FULFILLED" | "CANCELLED", "note"?: "..." }`.

> **Gotcha — Do NOT use `<a href=".../invoice.pdf">` directly!**
> The PDF routes require the `Authorization: Bearer <token>` header, which plain browser links don't send (it would return `401 Unauthorized`). Fetch as a `Blob` and open/download it:

```ts
export async function openOrderPdf(
  workspaceId: string,
  orderId: string,
  kind: "sales" | "purchase",
  token: string,
) {
  const path =
    kind === "sales"
      ? `/workspaces/${workspaceId}/sales-orders/${orderId}/invoice.pdf`
      : `/workspaces/${workspaceId}/purchase-orders/${orderId}/purchase-order.pdf`;

  const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`PDF download failed (${res.status})`);

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  window.open(objectUrl, "_blank", "noopener,noreferrer");
  // Revoke later to avoid memory leaks (or bind to an <a download> click)
  setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}
```

*(Same `fetch` + `Blob` pattern applies to `/catalog/csv/export` and `/ledger/csv/export`.)*

---

### F. Streaming AI Inventory Co-Pilot Drawer

| Method | Endpoint | Role | Purpose |
| --- | --- | --- | --- |
| `GET` | `/workspaces/:workspaceId/copilot/suggestions` | `VIEWER`+ | Returns `{ suggestions: string[] }` |
| `GET` | `/workspaces/:workspaceId/copilot/documents` | `VIEWER`+ | Returns `[{ fileName, chunkCount, uploadedAt }]` |
| `POST` | `/workspaces/:workspaceId/copilot/documents` | `ADMIN`, `MANAGER` | `{ fileName, pdfBase64? \| contentText?, supplierName?, effectiveDate? }` |
| `DELETE` | `/workspaces/:workspaceId/copilot/documents/:fileName` | `ADMIN`, `MANAGER` | Deletes chunks from `pgvector` (URL-encode `fileName`) |
| `POST` | `/workspaces/:workspaceId/copilot/chat` | `VIEWER`+ | Non-streaming JSON `{ answer, provider, citations, liveInsights }` |
| `POST` | `/workspaces/:workspaceId/copilot/chat/stream` | `VIEWER`+ | Streaming **SSE** (`text/event-stream`) for the chat drawer |

> **Gotcha — Do NOT use native `new EventSource()`!**
> Browser `EventSource` only supports `GET` requests without custom `Authorization` headers. Use `fetch()` + `ReadableStream` to consume the `POST` SSE stream:

```ts
export interface StreamMetaEvent {
  provider: "anthropic" | "openai" | "local-grounded";
  citations: CopilotCitationDto[];
  liveInsights: {
    horizonDays: number;
    snapshot: Record<string, number | null>;
    stockoutRisks: Array<Record<string, unknown>>;
    matchingSkus: Array<Record<string, unknown>>;
  };
}

export async function streamCopilotChat(params: {
  workspaceId: string;
  token: string;
  question: string;
  topK?: number;
  horizonDays?: number;
  onMeta: (meta: StreamMetaEvent) => void;
  onDelta: (textChunk: string) => void;
  onDone: () => void;
  signal?: AbortSignal;
}) {
  const base = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
  const res = await fetch(
    `${base}/workspaces/${params.workspaceId}/copilot/chat/stream`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.token}`,
      },
      body: JSON.stringify({
        question: params.question,
        topK: params.topK ?? 4,
        horizonDays: params.horizonDays ?? 14,
      }),
      signal: params.signal,
    },
  );

  if (!res.ok || !res.body) {
    throw new Error(`Copilot stream failed (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split("\n\n");
    buffer = frames.pop() ?? "";

    for (const frame of frames) {
      const eventMatch = frame.match(/^event:\s*(.+)$/m);
      const dataMatch = frame.match(/^data:\s*(.+)$/m);
      if (!eventMatch || !dataMatch) continue;

      const event = eventMatch[1].trim();
      const payload = JSON.parse(dataMatch[1]);

      if (event === "meta") params.onMeta(payload as StreamMetaEvent);
      else if (event === "delta") params.onDelta(payload.text as string);
      else if (event === "done") params.onDone();
    }
  }
}
```

---

### G. Live Activity Feed & POS Webhook Settings

- **Activity Feed:** `GET /workspaces/:workspaceId/activity?eventType=&limit=30`
  - Returns `[{ id, workspaceId, eventType, summary, metadata, actorUserId, actorName, createdAt }]`.
  - Highlight `eventType === "LOW_STOCK_ALERT"` with a warning badge!
- **Rotate Webhook Secret (`ADMIN` only):** `POST /workspaces/:workspaceId/webhooks/secret`
  - Returns `{ workspaceId, webhookSecret: "whsec_...", signatureHeader: "x-stockpulse-signature", signatureFormat }`.
- **Simulate a Signed POS Scan Event (`POST /webhooks/workspaces/:workspaceId/pos`):**
  ```bash
  BODY='{"eventId":"pos_test_001","eventType":"POS_SALE","sku":"USBC-65W-BLK","quantity":1}'
  SIG="sha256=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$WEBHOOK_SECRET" -hex | awk '{print $2}')"
  curl -X POST "http://localhost:4000/webhooks/workspaces/$WORKSPACE_ID/pos" \
    -H "Content-Type: application/json" \
    -H "x-stockpulse-signature: $SIG" \
    -d "$BODY"
  ```
  *(Re-sending the exact same `eventId` returns `{"status":"duplicate_ignored"}` — great for demonstrating idempotency in the Loom demo!)*

---

## 5. HTTP Error & Zod Validation Mapping

| HTTP Status | Meaning | Example Payload / UI Action |
| --- | --- | --- |
| `400 Bad Request` | Zod validation failure, invalid state transition, or insufficient stock | `{ message: "Validation failed", errors: [{ path: "variants.0.sku", message: "..." }] }` — loop `err.fieldErrors` into `react-hook-form`'s `setError(e.path, { message: e.message })` |
| `401 Unauthorized` | Missing, invalid, or expired JWT (or bad webhook HMAC) | Clear stored token and redirect to Sign-In |
| `403 Forbidden` | Cross-tenant access or insufficient RBAC role (`VIEWER` hitting PO/Admin route) | Show friendly permission toast |
| `404 Not Found` | Resource UUID doesn't exist in the active workspace | Show empty/not-found state |
| `409 Conflict` | Duplicate email, duplicate SKU in workspace, or already-invited member | Highlight the conflicting field (`email` / `sku`) |
| `429 Too Many Requests` | Hit rate limit on `/auth/*` or `/copilot/chat*` | `{ statusCode: 429, message, retryAfterSeconds }` — disable submit button with countdown |
