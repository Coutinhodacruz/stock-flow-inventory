# StockPulse Backend (`@stockflow/backend`)

Multi-tenant B2B Inventory, Order Management & AI Co-Pilot backend for **StockPulse** (formerly placeholder name *StockFlow*), built with **NestJS 12**, **Drizzle ORM**, **PostgreSQL 16 (`pgvector`)**, and **Zod**.

> **Interactive API Docs (Swagger UI):** Start the backend (`npm run dev`) and open **`http://localhost:4000/docs`** (or import **`http://localhost:4000/openapi.json`** into Postman, Insomnia, or `openapi-typescript`).  
> **Frontend Integration (Dominic):** Start with [**FRONTEND_HANDOFF.md**](./FRONTEND_HANDOFF.md) for 60-second setup, 1-click demo auth, role visibility rules, TanStack `useInfiniteQuery` ledger pagination, authenticated PDF Blob downloads, and the `POST` SSE streaming AI Co-Pilot snippet.  
> **Architecture & Security:** See [**ARCHITECTURE_AND_SECURITY.md**](./ARCHITECTURE_AND_SECURITY.md) for ERD cardinalities, UML Class/Use-Case diagrams, tradeoffs, and the red-team security audit.

---

## 1. System Architecture

```mermaid
flowchart LR
  Client["Next.js Frontend / POS Scanner"] --> Auth["JwtAuthGuard / HMAC Signature"]
  Auth --> Tenant["WorkspaceAccessGuard + @Roles RBAC"]
  Tenant --> Catalog["Catalog & CSV Module"]
  Tenant --> Ledger["Immutable Stock Ledger (FOR UPDATE)"]
  Tenant --> Orders["Sales & Purchase Order State Machine + PDF 1.4"]
  Tenant --> Copilot["Hybrid pgvector RAG + Live SQL Tools"]
  Tenant --> Dashboard["Single-Trip Dashboard KPI Aggregator"]
  Catalog --> PG[("PostgreSQL 16 + pgvector")]
  Ledger --> PG
  Orders --> Ledger
  Copilot --> PG
  Dashboard --> PG
```

### Four Core Engineering Invariants
1. **Integer Minor-Unit Money (`BIGINT`):** Every monetary field (`cost_price_minor`, `selling_price_minor`, `unit_price_minor`, `total_amount_minor`) is stored in minor units (**kobo** for `NGN`, **cents** for `USD`) with PostgreSQL `CHECK (>= 0)` constraints—eliminating IEEE-754 floating-point rounding drift.
2. **Append-Only Stock Ledger & Concurrency Safety:** `product_variants.current_stock` has no direct update endpoint. It **only** changes inside `StockLedgerService.recordMovementInTx()`, which acquires a `SELECT ... FOR UPDATE` row lock on the variant, rejects negative balances, inserts an immutable `stock_ledger` row stamped with `clock_timestamp()`, and updates `current_stock` in the same ACID transaction.
3. **Defense-in-Depth Multi-Tenancy & Margin RBAC:** Every workspace endpoint runs `WorkspaceAccessGuard` (verifying `(workspace_id, user_id)` membership + `@Roles('ADMIN' | 'MANAGER' | 'VIEWER')`), every SQL/vector query filters explicitly by `workspace_id`, and `sanitizeVariantForRole()` masks `costPriceMinor` / profit margins for non-`ADMIN` staff across REST, CSV exports, Dashboard KPIs, and AI Co-Pilot prompts.
4. **Deadlock-Free Multi-Item Order Locking:** Order transitions lock the parent order row first (`FOR UPDATE`) to stop double-click race conditions, then sort line items by `variantId ASC` before acquiring variant locks so concurrent overlapping orders can never deadlock.

---

## 2. Quick Start & Scripts

```bash
# 1. Start PostgreSQL 16 + pgvector (mapped to localhost:5433)
docker compose up -d

# 2. Apply migrations & seed the "Lagos MegaMart & Tech Hub" Live Demo workspace
cd backend
npm run db:migrate
npm run db:seed

# 3. Start NestJS dev server on http://localhost:4000
npm run dev

# 4. Run the full 6-suite integration, concurrency & RAG verification pipeline
npm run verify:all
```

| Script | Description |
| --- | --- |
| `npm run dev` | Start NestJS in watch mode (`PORT=4000`) |
| `npm test` | Run Vitest unit test suite (`tests/stockflow.spec.ts`) |
| `npm run build` | Compile production bundle to `dist/` |
| `npm run db:generate` | Generate Drizzle SQL migration from `src/db/schema.ts` |
| `npm run db:migrate` | Enable `pgvector` and apply pending SQL migrations |
| `npm run db:seed` | Idempotently seed the flagship Live Demo workspace |
| `npm run db:backup:verify` | Run compressed `pg_dump` + full `pg_restore` drill into a scratch DB |
| `npm run db:studio` | Launch Drizzle Studio visual DB browser |
| `npm run verify:all` | Run all 7 end-to-end verification suites (`auth`, `ledger`, `uploads`, `webhooks`, `orders`, `copilot`, `demo`) |

---

## 3. REST API Reference (Frontend Integration Guide)

All protected routes expect `Authorization: Bearer <accessToken>`.

### Health & Authentication
| Method | Endpoint | Auth / Role | Purpose |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Liveness check (`{"status":"ok"}`) |
| `GET` | `/ready` | Public | Database readiness check (`{"status":"ready"}`) |
| `POST` | `/auth/register` | Public | Register user + create initial workspace (`ADMIN`) |
| `POST` | `/auth/login` | Public | Email/password login -> JWT + workspaces |
| `POST` | `/auth/demo` | Public | 1-click Live Demo login (`{ "role"?: "ADMIN" \| "MANAGER" \| "VIEWER" }`) |
| `GET` | `/auth/me` | JWT | Current user profile + workspace memberships |

### Workspaces, Team RBAC & Dashboard
| Method | Endpoint | Role | Purpose |
| --- | --- | --- | --- |
| `GET` | `/workspaces` | Any authenticated | List user's workspaces & roles |
| `POST` | `/workspaces` | Any authenticated | Create an additional workspace |
| `GET` | `/workspaces/:workspaceId` | `VIEWER`+ | Workspace metadata + caller's `myRole` |
| `GET` | `/workspaces/:workspaceId/dashboard` | `VIEWER`+ | Single-trip Dashboard KPIs, low-stock, 14d stockout forecast & activity |
| `GET` | `/workspaces/:workspaceId/members` | `VIEWER`+ | List workspace members |
| `POST` | `/workspaces/:workspaceId/members` | `ADMIN` | Invite team member (`email`, `role`) |
| `PATCH` | `/workspaces/:workspaceId/members/:memberId` | `ADMIN` | Update member role (protects last `ADMIN`) |

### Catalog, SKU Variants, Suppliers & Bulk CSV
| Method | Endpoint | Role | Purpose |
| --- | --- | --- | --- |
| `GET` | `/workspaces/:workspaceId/products` | `VIEWER`+ | Paginated catalog (`?search=&category=&includeInactive=&limit=&offset=`) |
| `POST` | `/workspaces/:workspaceId/products` | `ADMIN`, `MANAGER` | Create product + inline variants + audited opening stock |
| `GET` | `/workspaces/:workspaceId/products/:productId` | `VIEWER`+ | Get product + variants (cost/margin masked for non-`ADMIN`) |
| `PATCH` | `/workspaces/:workspaceId/products/:productId` | `ADMIN`, `MANAGER` | Update or soft-archive (`isActive: false`) product |
| `POST` | `/workspaces/:workspaceId/products/:productId/variants` | `ADMIN`, `MANAGER` | Add SKU variant to product |
| `PATCH` | `/workspaces/:workspaceId/variants/:variantId` | `ADMIN`, `MANAGER` | Update SKU, attributes, prices (`costPriceMinor` requires `ADMIN`) |
| `GET` | `/workspaces/:workspaceId/variants/low-stock` | `VIEWER`+ | Active variants where `currentStock <= lowStockThreshold` |
| `GET` / `POST` / `PATCH` | `/workspaces/:workspaceId/suppliers` | `VIEWER`+ / `MANAGER`+ | List, create, or update suppliers |
| `POST` | `/workspaces/:workspaceId/uploads/product-image` | `ADMIN`, `MANAGER` | Magic-byte verified PNG/JPEG/WebP upload + optional `productId` link |
| `POST` | `/workspaces/:workspaceId/uploads/presign` | `ADMIN`, `MANAGER` | AWS SigV4 presigned `PUT` URL for S3 / Cloudflare R2 (or local direct fallback) |
| `GET` | `/uploads/products/:workspaceId/:fileName` | Public | Hardened image delivery (`nosniff`, `CSP: default-src 'none'`) |
| `POST` | `/workspaces/:workspaceId/catalog/csv/import` | `ADMIN`, `MANAGER` | Bulk CSV import (`{ csvText, dryRun? }`, supports `attr_*` columns) |
| `GET` | `/workspaces/:workspaceId/catalog/csv/export` | `VIEWER`+ | Download RFC 4180 catalog CSV (formula-injection safe) |

### Immutable Stock Ledger, POS Webhooks & Activity Feed
| Method | Endpoint | Role / Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/workspaces/:workspaceId/ledger` | `VIEWER`+ | Keyset cursor-paginated ledger (`?cursor=&limit=&variantId=&movementType=`) |
| `POST` | `/workspaces/:workspaceId/ledger/movements` | `ADMIN`, `MANAGER` | Record manual `IN`, `OUT`, or `ADJUSTMENT` movement |
| `GET` | `/workspaces/:workspaceId/ledger/csv/export` | `VIEWER`+ | Export stock ledger history as CSV |
| `POST` | `/workspaces/:workspaceId/webhooks/secret` | `ADMIN` | Generate/rotate `whsec_...` POS webhook secret |
| `POST` | `/webhooks/workspaces/:workspaceId/pos` | `x-stockpulse-signature` | Idempotent HMAC-verified POS sale / return / barcode restock ingestion (also accepts legacy `x-stockflow-signature`) |
| `GET` | `/workspaces/:workspaceId/activity` | `VIEWER`+ | Live workspace audit stream & automated `LOW_STOCK_ALERT` feed |

### Sales Orders, Purchase Orders & Branded PDFs
| Method | Endpoint | Role | Purpose |
| --- | --- | --- | --- |
| `GET` / `POST` | `/workspaces/:workspaceId/sales-orders` | `VIEWER`+ / `MANAGER`+ | List (`?status=&channel=`) or create customer Sales Orders (`channel`: `DIRECT \| WHATSAPP \| INSTAGRAM \| TIKTOK \| WALK_IN \| OTHER`) |
| `GET` | `/workspaces/:workspaceId/sales-orders/:orderId` | `VIEWER`+ | Sales Order detail + enriched line items |
| `POST` | `/workspaces/:workspaceId/sales-orders/:orderId/status` | `ADMIN`, `MANAGER` | Transition `DRAFT -> CONFIRMED -> FULFILLED / CANCELLED` |
| `GET` | `/workspaces/:workspaceId/sales-orders/:orderId/invoice.pdf` | `VIEWER`+ | Download branded A4 PDF 1.4 Sales Invoice |
| `GET` / `POST` | `/workspaces/:workspaceId/purchase-orders` | `VIEWER`+ / `MANAGER`+ | List or create supplier Purchase Orders |
| `GET` | `/workspaces/:workspaceId/purchase-orders/:orderId` | `VIEWER`+ | Purchase Order detail + supplier & line items |
| `POST` | `/workspaces/:workspaceId/purchase-orders/:orderId/status` | `ADMIN`, `MANAGER` | Transition `DRAFT -> CONFIRMED -> FULFILLED / CANCELLED` |
| `GET` | `/workspaces/:workspaceId/purchase-orders/:orderId/purchase-order.pdf` | `VIEWER`+ | Download branded A4 PDF 1.4 Purchase Order |

### AI Inventory Co-Pilot (`pgvector` RAG + Live SQL Tools)
| Method | Endpoint | Role | Purpose |
| --- | --- | --- | --- |
| `GET` | `/workspaces/:workspaceId/copilot/suggestions` | `VIEWER`+ | Starter natural-language inventory prompts |
| `POST` | `/workspaces/:workspaceId/copilot/documents` | `ADMIN`, `MANAGER` | Upload supplier PDF (`pdfBase64`) or text (`contentText`) into `pgvector` |
| `GET` | `/workspaces/:workspaceId/copilot/documents` | `VIEWER`+ | List indexed workspace documents |
| `DELETE` | `/workspaces/:workspaceId/copilot/documents/:fileName` | `ADMIN`, `MANAGER` | Remove document chunks from `pgvector` |
| `POST` | `/workspaces/:workspaceId/copilot/chat` | `VIEWER`+ | Grounded RAG answer + `citations` + `liveInsights` |
| `POST` | `/workspaces/:workspaceId/copilot/chat/stream` | `VIEWER`+ | SSE (`text/event-stream`) streaming answer (`meta` -> `delta` -> `done`) |
