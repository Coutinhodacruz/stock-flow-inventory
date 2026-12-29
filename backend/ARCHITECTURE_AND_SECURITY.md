# StockFlow Backend: Complete Engineering, UML, Tradeoffs & Security Guide

This guide explains **every layer of the StockFlow Inventory backend** (`src/db/schema.ts`, `src/app.module.ts`) from first principles—so you cannot only maintain and extend it, but explain and defend every design choice on a whiteboard.

---

## 1. Entity-Relationship Diagram (ERD) & Minimum/Maximum Cardinalities

### How to Read `(Min, Max)` Cardinalities in Plain English
Every line between two database tables answers **two questions** (one in each direction):
1. **Minimum cardinality (`0` vs `1` — Optional vs Mandatory):** *"Can row A exist in the database right now with **zero** matching rows in B (`0`), or must it have **at least one** (`1`)?"*
2. **Maximum cardinality (`1` vs `N` — Singular vs Many):** *"Can row A link to **at most one** row in B (`1`), or **many** rows (`N`)?"*

In Crow's Foot notation on the diagram below:
- `||` means **`(1, 1)`** — Mandatory One *(minimum 1, maximum 1)*
- `|o` means **`(0, 1)`** — Optional One *(minimum 0, maximum 1)*
- `|{` means **`(1, N)`** — Mandatory Many *(minimum 1, maximum many)*
- `o{` means **`(0, N)`** — Optional Many *(minimum 0, maximum many)*

```mermaid
erDiagram
    WORKSPACES ||--|{ WORKSPACE_MEMBERS : "has (1..N)"
    USERS ||--o{ WORKSPACE_MEMBERS : "joins (0..N)"

    WORKSPACES ||--o{ PRODUCTS : "owns (0..N)"
    PRODUCTS ||--o{ PRODUCT_VARIANTS : "defines (0..N)"
    WORKSPACES ||--o{ PRODUCT_VARIANTS : "scopes (0..N)"

    WORKSPACES ||--o{ SUPPLIERS : "contracts (0..N)"

    WORKSPACES ||--o{ STOCK_LEDGER : "audits (0..N)"
    PRODUCT_VARIANTS ||--o{ STOCK_LEDGER : "tracks (0..N)"
    USERS |o--o{ STOCK_LEDGER : "authored_by (0..N)"

    WORKSPACES ||--o{ SALES_ORDERS : "issues (0..N)"
    USERS |o--o{ SALES_ORDERS : "created_by (0..N)"
    SALES_ORDERS ||--|{ ORDER_ITEMS : "bills (1..N)"

    WORKSPACES ||--o{ PURCHASE_ORDERS : "orders (0..N)"
    SUPPLIERS ||--o{ PURCHASE_ORDERS : "fulfills (0..N)"
    USERS |o--o{ PURCHASE_ORDERS : "created_by (0..N)"
    PURCHASE_ORDERS ||--|{ ORDER_ITEMS : "requests (1..N)"

    PRODUCT_VARIANTS ||--o{ ORDER_ITEMS : "referenced_in (0..N)"

    WORKSPACES ||--o{ DOCUMENTS : "indexes (0..N)"
    WORKSPACES ||--o{ ACTIVITY_LOGS : "streams (0..N)"
    USERS |o--o{ ACTIVITY_LOGS : "triggered_by (0..N)"
    WORKSPACES ||--o{ WEBHOOK_EVENTS : "deduplicates (0..N)"

    WORKSPACES {
        uuid id PK
        text name
        text slug UK
        varchar currency_code
        enum subscription_tier
        text webhook_secret
        timestamptz created_at
        timestamptz updated_at
    }

    USERS {
        uuid id PK
        text external_auth_id UK
        text email UK
        text password_hash
        text full_name
        text avatar_url
        timestamptz created_at
    }

    WORKSPACE_MEMBERS {
        uuid id PK
        uuid workspace_id FK
        uuid user_id FK
        enum role
        timestamptz invited_at
    }

    PRODUCTS {
        uuid id PK
        uuid workspace_id FK
        text name
        text description
        text category
        text image_url
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    PRODUCT_VARIANTS {
        uuid id PK
        uuid workspace_id FK
        uuid product_id FK
        text sku
        jsonb attributes
        bigint cost_price_minor
        bigint selling_price_minor
        int low_stock_threshold
        int current_stock
        timestamptz created_at
        timestamptz updated_at
    }

    SUPPLIERS {
        uuid id PK
        uuid workspace_id FK
        text name
        text contact_email
        text phone
        text address
        timestamptz created_at
    }

    STOCK_LEDGER {
        uuid id PK
        uuid workspace_id FK
        uuid variant_id FK
        enum movement_type
        int quantity_delta
        int balance_after
        enum reference_type
        uuid reference_id
        text note
        uuid created_by FK
        timestamptz created_at
    }

    SALES_ORDERS {
        uuid id PK
        uuid workspace_id FK
        text order_number
        text party_name
        text party_email
        enum status
        bigint total_amount_minor
        text notes
        uuid created_by FK
        timestamptz created_at
        timestamptz updated_at
    }

    PURCHASE_ORDERS {
        uuid id PK
        uuid workspace_id FK
        text order_number
        uuid supplier_id FK
        enum status
        bigint total_amount_minor
        text notes
        uuid created_by FK
        timestamptz created_at
        timestamptz updated_at
    }

    ORDER_ITEMS {
        uuid id PK
        uuid workspace_id FK
        uuid order_id
        enum order_type
        uuid variant_id FK
        int quantity
        bigint unit_price_minor
    }

    DOCUMENTS {
        uuid id PK
        uuid workspace_id FK
        text file_name
        int chunk_index
        text content_text
        vector_1536 embedding
        jsonb metadata
        timestamptz created_at
    }

    ACTIVITY_LOGS {
        uuid id PK
        uuid workspace_id FK
        uuid actor_user_id FK
        text event_type
        text summary
        jsonb metadata
        timestamptz created_at
    }

    WEBHOOK_EVENTS {
        uuid id PK
        uuid workspace_id FK
        text external_event_id
        text event_type
        jsonb payload
        timestamptz processed_at
    }
```

### Deep-Dive Explanation of Every Relationship & Cardinality

1. **`WORKSPACES` ↔ `USERS` (Many-to-Many resolved via `WORKSPACE_MEMBERS`):**
   - A `User` can belong to multiple businesses, and a `Workspace` has multiple staff members (`M:N`). Relational databases resolve `M:N` relationships using an **associative (junction) entity**: `workspace_members` with `UNIQUE(workspace_id, user_id)` so the same person cannot be added twice to the same shop.
   - **`Workspace -> WorkspaceMember` is `(1, N)`:** Every workspace is created inside an atomic transaction that immediately inserts its creator as `ADMIN`, and our Last-Admin guard prevents demoting or removing the final `ADMIN`—so a live workspace **never has 0 members**.
   - **`User -> WorkspaceMember` is `(0, N)`:** Minimum is `0` because a user could be removed from a workspace while keeping their user account.
2. **`PRODUCTS` ↔ `PRODUCT_VARIANTS` (`(1, 1)` to `(0, N)`):**
   - `Products` hold shared catalog info (*"Adire Silk Wrap Dress"*), while `ProductVariants` hold the actual sellable stock-keeping units (`SKU: ADIRE-DRESS-M`, price, and stock count).
   - A `Product` can temporarily exist with `0` variants right after creation before sizes/colors are added `(0, N)`, whereas every `ProductVariant` **must** belong to exactly `(1, 1)` `Product` and `(1, 1)` `Workspace`.
3. **`PRODUCT_VARIANTS` ↔ `STOCK_LEDGER` (`(1, 1)` to `(0, N)` with `ON DELETE RESTRICT`):**
   - If a variant is created with `initialStock: 0`, it starts with `0` ledger rows; over its lifetime it accumulates `N` immutable movements `(0, N)`.
   - Conversely, every `stock_ledger` row points to **exactly one** `(1, 1)` `variant_id` with **`ON DELETE RESTRICT`**. Why `RESTRICT` instead of `CASCADE`? Because deleting a product that was traded in January would silently erase January's audit history! Postgres blocks hard-deletion once 1+ ledger rows exist; instead, merchants archive old items with `products.is_active = false`.
4. **`USERS` ↔ `STOCK_LEDGER` and `ACTIVITY_LOGS` (`(0, 1)` to `(0, N)` with `ON DELETE SET NULL`):**
   - That `(0, 1)` minimum of `0` on the user side exists for **two real-world reasons**:
     1. When an **external POS barcode scanner** fires a webhook (`POST /webhooks/workspaces/:id/pos`), there is no human user logged in—so `created_by` / `actor_user_id` is `NULL` (`0` user).
     2. If an employee leaves the company and their `users` row is deleted, `ON DELETE SET NULL` preserves the historical `stock_ledger` row while setting `created_by = NULL`.
5. **`SALES_ORDERS` / `PURCHASE_ORDERS` ↔ `ORDER_ITEMS` (`(1, 1)` to `(1, N)`):**
   - An empty order with `0` line items makes no business sense, so our Zod schema enforces `.min(1)` item inside the creation transaction—making the minimum cardinality `1` (`1..N`).
   - Every `purchase_order` requires `(1, 1)` `supplier_id` (`ON DELETE RESTRICT`, so you cannot delete a supplier who has historical POs on record).

---

## 2. UML Class Diagrams & Object-Oriented Principles Explained

**All five core UML relationships and OOP principles** (**Inheritance**, **Interface Realization & Polymorphism**, **Composition**, **Aggregation**, and **Dependency/Encapsulation**) exist in StockFlow across two distinct layers:
1. **Layer A: The Domain Model** (how business entities own, aggregate, and specialize each other).
2. **Layer B: The NestJS Service & Guard Architecture** (how runtime classes implement interfaces polymorphically and aggregate shared singletons via Dependency Injection).

### Legend of Official UML Class Arrows Used Below
- `Parent <|-- Child` **(Inheritance / Generalization — solid line, hollow triangle):** *"Child **is-a** specialized kind of Parent"*.
- `Interface <|.. Class` **(Realization — dashed line, hollow triangle):** *"Class **implements** Interface contract"* (enables **Polymorphism**).
- `Whole *-- Part` **(Composition — solid line, filled black diamond `◆`):** *"Strong **part-of** ownership"* (destroying the Whole destroys the Part).
- `Container o-- Member` **(Aggregation — solid line, hollow white diamond `◇`):** *"Weak **has-a** / shared reference"* (Member survives independently of Container).
- `Client ..> Helper` **(Dependency — dashed open arrow):** *"Transient **uses-a**"* (stateless helper call or DTO parameter).

---

### Diagram 2A: Domain Object Model (Composition, Aggregation & Order Inheritance)

```mermaid
classDiagram
    class Workspace {
        +UUID id
        +String name
        +String slug
        +String currencyCode
        +SubscriptionTier subscriptionTier
        +String webhookSecret
    }

    class User {
        +UUID id
        +String email
        -String passwordHash
        +String fullName
    }

    class WorkspaceMember {
        +UUID id
        +WorkspaceRole role
        +Date invitedAt
    }

    class Product {
        +UUID id
        +String name
        +String category
        +String imageUrl
        +Boolean isActive
    }

    class ProductVariant {
        +UUID id
        +String sku
        +Map attributes
        -BigInt costPriceMinor
        +BigInt sellingPriceMinor
        +Int lowStockThreshold
        -Int currentStock
        +sanitizeForRole(role) VariantDto
    }

    class StockLedgerEntry {
        +UUID id
        +MovementType movementType
        +Int quantityDelta
        +Int balanceAfter
        +ReferenceType referenceType
        +Date createdAt
    }

    class Supplier {
        +UUID id
        +String name
        +String contactEmail
    }

    class AbstractOrder {
        <<abstract>>
        +UUID id
        +UUID workspaceId
        +String orderNumber
        +OrderStatus status
        +BigInt totalAmountMinor
        +String notes
        +validateTransition(nextStatus)* void
        +applyStockImpactOnTransition(nextStatus)* void
        +renderPdfDocument()* Buffer
    }

    class SalesOrder {
        +String partyName
        +String partyEmail
        +applyStockImpactOnTransition(nextStatus) void
        +renderPdfDocument() Buffer
    }

    class PurchaseOrder {
        +UUID supplierId
        +applyStockImpactOnTransition(nextStatus) void
        +renderPdfDocument() Buffer
    }

    class OrderItem {
        +UUID id
        +Int quantity
        +BigInt unitPriceMinor
        +computeLineTotal() BigInt
    }

    class SupplierDocument {
        +String fileName
        +String supplierName
    }

    class DocumentChunk {
        +UUID id
        +Int chunkIndex
        +String contentText
        +Vector1536 embedding
    }

    Workspace "1" *-- "1..*" WorkspaceMember : Composition (owns lifecycle)
    Workspace "0..*" o-- "1..*" User : Aggregation (User survives Workspace)
    Workspace "1" *-- "0..*" Product : Composition
    Product "1" *-- "0..*" ProductVariant : Composition (variants die with Product)
    SupplierDocument "1" *-- "1..*" DocumentChunk : Composition (chunks die with Doc)

    AbstractOrder <|-- SalesOrder : Inheritance (is-a Order)
    AbstractOrder <|-- PurchaseOrder : Inheritance (is-a Order)
    AbstractOrder "1" *-- "1..*" OrderItem : Composition (lines owned by Order)

    PurchaseOrder "0..*" o-- "1" Supplier : Aggregation (RESTRICT - Supplier independent)
    ProductVariant "1" o-- "0..*" StockLedgerEntry : Aggregation (RESTRICT - audit protected)
    OrderItem "0..*" o-- "1" ProductVariant : Aggregation (references SKU)
    User "0..1" o-- "0..*" StockLedgerEntry : Aggregation (SET NULL - ledger survives User)
```

---

### Diagram 2B: NestJS Backend Architecture (Polymorphism, Realization, DI Aggregation & Composition)

```mermaid
classDiagram
    class CanActivate {
        <<interface>>
        +canActivate(context) Promise~boolean~
    }

    class PipeTransform {
        <<interface>>
        +transform(value) TOutput
    }

    class OnApplicationShutdown {
        <<interface>>
        +onApplicationShutdown() Promise~void~
    }

    class HttpException {
        +Int status
        +Object response
    }

    class BadRequestException
    class UnauthorizedException
    class ForbiddenException
    class NotFoundException
    class ConflictException

    class EmbeddingStrategy {
        <<interface>>
        +embedTexts(chunks) Promise~VectorList~
    }

    class OpenAiEmbeddingProvider {
        +embedTexts(chunks) Promise~VectorList~
    }

    class LocalFeatureHashProvider {
        +embedTexts(chunks) Promise~VectorList~
    }

    class ImageStorageStrategy {
        <<interface>>
        +storeOrPresign(image) Promise~StorageUrl~
    }

    class S3SigV4StorageProvider {
        +storeOrPresign(image) Promise~StorageUrl~
    }

    class LocalDiskStorageProvider {
        +storeOrPresign(image) Promise~StorageUrl~
    }

    class JwtAuthGuard {
        +canActivate(context) Promise~boolean~
    }

    class WorkspaceAccessGuard {
        +canActivate(context) Promise~boolean~
    }

    class RateLimitGuard {
        -Map buckets
        +canActivate(context) boolean
    }

    class ZodValidationPipe {
        -ZodType schema
        +transform(value) TOutput
    }

    class AppModule {
        <<root container>>
    }

    class DbModule {
        +Pool pgPool
        +Database drizzleDb
        +onApplicationShutdown() Promise~void~
    }

    class StockLedgerService {
        +recordMovementInTx(tx, params) Promise~MovementResult~
        +recordMovement(params) Promise~MovementResult~
        +listMovements(workspaceId, query) Promise~CursorPage~
    }

    class CatalogService {
        +createProduct(workspaceId, userId, role, input) Promise~Product~
        +importCatalogCsv(workspaceId, userId, role, input) Promise~CsvResult~
    }

    class OrdersService {
        +transitionSalesOrderStatus(wsId, id, uid, input) Promise~SalesOrder~
        +transitionPurchaseOrderStatus(wsId, id, uid, input) Promise~PurchaseOrder~
    }

    class WebhooksService {
        +ingestPosWebhook(params) Promise~WebhookResult~
    }

    class CopilotService {
        +ingestDocument(wsId, uid, input) Promise~IngestResult~
        +chat(wsId, meta, role, input) Promise~CopilotReply~
    }

    class UploadsService {
        +uploadProductImage(params) Promise~UploadResult~
    }

    class PdfGeneratorUtil {
        <<utility>>
        +generateOrderPdfBuffer(doc) Buffer
    }

    class CsvParserUtil {
        <<utility>>
        +parseCsvRecords(text) CsvData
        +stringifyCsv(headers, rows) string
    }

    CanActivate <|.. JwtAuthGuard : Realization (Polymorphic Guard)
    CanActivate <|.. WorkspaceAccessGuard : Realization (Polymorphic Guard)
    CanActivate <|.. RateLimitGuard : Realization (Polymorphic Guard)
    PipeTransform <|.. ZodValidationPipe : Realization
    OnApplicationShutdown <|.. DbModule : Realization

    HttpException <|-- BadRequestException : Inheritance
    HttpException <|-- UnauthorizedException : Inheritance
    HttpException <|-- ForbiddenException : Inheritance
    HttpException <|-- NotFoundException : Inheritance
    HttpException <|-- ConflictException : Inheritance

    EmbeddingStrategy <|.. OpenAiEmbeddingProvider : Realization (Polymorphic)
    EmbeddingStrategy <|.. LocalFeatureHashProvider : Realization (Polymorphic)
    ImageStorageStrategy <|.. S3SigV4StorageProvider : Realization (Polymorphic)
    ImageStorageStrategy <|.. LocalDiskStorageProvider : Realization (Polymorphic)

    AppModule *-- DbModule : Module Composition
    AppModule *-- StockLedgerService : Lifecycle Ownership
    AppModule *-- CatalogService : Lifecycle Ownership
    AppModule *-- OrdersService : Lifecycle Ownership
    AppModule *-- CopilotService : Lifecycle Ownership

    CatalogService o-- StockLedgerService : DI Aggregation (shared singleton)
    OrdersService o-- StockLedgerService : DI Aggregation (shared singleton)
    WebhooksService o-- StockLedgerService : DI Aggregation (shared singleton)
    StockLedgerService o-- DbModule : DI Aggregation

    CopilotService o-- EmbeddingStrategy : Strategy Aggregation
    UploadsService o-- ImageStorageStrategy : Strategy Aggregation

    OrdersService ..> PdfGeneratorUtil : Dependency
    CatalogService ..> CsvParserUtil : Dependency
```

### How Each OOP Principle Works in Your Code (And Why!)

1. **Polymorphism & Interface Realization (`<|..`):**
   - **Guard Pipeline Polymorphism:** `JwtAuthGuard`, `WorkspaceAccessGuard`, and `RateLimitGuard` all implement NestJS's `CanActivate` interface (`canActivate(context)`). NestJS iterates over an array of `CanActivate` references polymorphically—invoking `.canActivate(ctx)` uniformly while each concrete guard performs completely different logic (JWT HMAC check vs. Postgres membership lookup vs. token-bucket throttling).
   - **Strategy Polymorphism:** `CopilotService` consumes `1536`-d embeddings polymorphically whether backed by `OpenAiEmbeddingProvider` or `LocalFeatureHashProvider`, and `UploadsService` switches polymorphically between `S3SigV4StorageProvider` and `LocalDiskStorageProvider`.
2. **Aggregation (`o--`) vs. Composition (`*--`) — Key OOP Distinction:**
   - **Composition (`*--` — filled diamond)** represents **exclusive lifecycle ownership**: an `OrderItem` cannot exist without its parent `SalesOrder`; `DocumentChunk`s die when their `SupplierDocument` is deleted.
   - **Aggregation (`o--` — hollow diamond)** represents **shared, independent lifecycle**: `CatalogService`, `OrdersService`, and `WebhooksService` all aggregate `StockLedgerService` via NestJS Dependency Injection (`constructor(@Inject(StockLedgerService) ...)`). None of them instantiate `new StockLedgerService()` privately—they share a container-managed singleton that outlives any individual caller. Likewise, `Workspace o-- User` is Aggregation because deleting a workspace does not delete the `User`!
3. **Inheritance (`<|--`) — And Why Services Use *"Composition/Aggregation Over Inheritance"*:**
   - Inheritance is used where a true **"is-a"** hierarchy exists (`HttpException <|-- ForbiddenException`, `AbstractOrder <|-- SalesOrder / PurchaseOrder`).
   - We deliberately **avoided** a `BaseCrudService <|-- CatalogService, StockLedgerService` inheritance hierarchy (**the Fragile Base Class Problem**): inheriting generic `.update()` methods on inventory tables risks callers mutating `current_stock` directly and bypassing the immutable ledger! Aggregating `StockLedgerService` instead enforces **Encapsulation**: `recordMovementInTx()` is the single narrow doorway able to change stock counts.

---

## 3. Use Case Diagrams & End-to-End Workflow Walkthrough

```mermaid
flowchart LR
    Admin["Actor: Workspace Admin (Owner)"]
    Manager["Actor: Store Manager"]
    Viewer["Actor: Sales Desk / Viewer"]
    POS["Actor: External POS / Barcode Scanner"]
    Visitor["Actor: Recruiter / Prospective Buyer"]

    subgraph Boundary["StockFlow Multi-Tenant Backend System Boundary"]
        UC_Demo(["UC1: 1-Click Live Demo Login & Role Persona Switch"])
        UC_Team(["UC2: Invite Team, Assign Roles & Rotate Webhook Secret"])
        UC_Margin(["UC3: View & Edit Unit Cost Prices + Gross Profit KPIs"])
        UC_Catalog(["UC4: Manage Products, SKU Variants, Images & CSV Import"])
        UC_Ledger(["UC5: Record Manual Stock IN / OUT / Shrinkage Adjustment"])
        UC_PO(["UC6: Create & Receive Supplier Purchase Orders + PO PDF"])
        UC_SO(["UC7: Create, Confirm, Fulfill or Cancel Customer Sales Orders"])
        UC_Docs(["UC8: Upload Supplier PDF Price Lists to pgvector"])
        UC_Read(["UC9: Search Catalog, Download Sales Invoice PDF & View Ledger"])
        UC_AI(["UC10: Query AI Co-Pilot (Citations + 14-Day Stockout Forecast)"])
        UC_PosHook(["UC11: Ingest HMAC-Signed Idempotent POS Barcode Event"])
    end

    Visitor --> UC_Demo

    Admin --> UC_Team
    Admin --> UC_Margin
    Admin --> UC_Catalog
    Admin --> UC_Ledger
    Admin --> UC_PO
    Admin --> UC_SO
    Admin --> UC_Docs
    Admin --> UC_Read
    Admin --> UC_AI

    Manager --> UC_Catalog
    Manager --> UC_Ledger
    Manager --> UC_PO
    Manager --> UC_SO
    Manager --> UC_Docs
    Manager --> UC_Read
    Manager --> UC_AI

    Viewer --> UC_Read
    Viewer --> UC_AI

    POS --> UC_PosHook
```

```mermaid
stateDiagram-v2
    [*] --> DRAFT : Create Order (0 stock change)

    DRAFT --> CONFIRMED : SO reserves stock (OUT) / PO sent in transit (0 change)
    DRAFT --> CANCELLED : Cancel Draft (0 stock change)

    CONFIRMED --> FULFILLED : SO delivered (0 change) / PO goods received (IN)
    CONFIRMED --> CANCELLED : SO reverses stock (IN) / PO cancelled (0 change)

    FULFILLED --> [*]
    CANCELLED --> [*]
```

---

## 4. Deep-Dive Architectural Tradeoffs

1. **Hybrid Append-Only Ledger + Cached `current_stock` (`FOR UPDATE`) vs. Pure `SUM()` vs. Direct Column Edits:** Gives `O(1)` catalog reads **and** 100% immutable financial auditability, trading off brief (~1–3ms) row-lock serialization on concurrent checkouts of the *same* SKU.
2. **PostgreSQL 16 + `pgvector` (`HNSW`) vs. Dedicated Vector DB (Pinecone/Qdrant):** Eliminates dual-database sync bugs ("ghost vectors" after workspace deletion) and stays within a `\$20/mo` cloud budget; if chunks exceed ~10–20M at scale, vector search can split onto a Postgres read replica.
3. **Hybrid `pgvector` RAG + Live SQL Tool-Calling vs. Pure Vector RAG:** Prevents stale stock counts and LLM arithmetic hallucinations by computing 14-day stockout velocity in SQL while retrieving supplier price lists via `pgvector`.
4. **Shared Multi-Tenant Tables (`workspace_id`) vs. Schema-per-Tenant:** Scales to thousands of SMEs on one Postgres pool without migration sprawl, requiring disciplined `workspace_id` filtering enforced by `WorkspaceAccessGuard` + service signatures.
5. **Keyset / Cursor Pagination `(created_at DESC, id DESC)` + `clock_timestamp()` vs. `OFFSET / LIMIT`:** Keeps ledger queries `O(log N)` (`<5ms` at 1M rows) and preserves exact lock-acquisition order, trading off arbitrary page-number jumps.
6. **Native `node:crypto`, `node:zlib` & Raw PDF 1.4 Writer vs. Puppeteer / C++ `bcrypt`:** Keeps container RAM `<120MB` and avoids ARM64/Alpine binary build failures, trading off full HTML/CSS layout rendering in invoices.
7. **Stateless Identity JWT + Live Postgres Membership Check:** Avoids needing a Redis session cluster on Day 1 while still revoking fired/demoted staff **immediately on their very next request**.

---

## 5. Explained Red-Team Security & Data-Leak Defenses

1. **Cross-Tenant IDOR:** Blocked by live `(workspace_id, user_id)` lookup in `WorkspaceAccessGuard` + mandatory `WHERE workspace_id = $1` on every SQL and `pgvector` query.
2. **Internal Profit-Margin Espionage:** `sanitizeVariantForRole()` strips `costPriceMinor` and `unitMarginMinor` for non-`ADMIN`s across REST, CSV Export, Dashboard KPIs, and **before** building AI Co-Pilot prompts; `VIEWER`s are blocked from Purchase Orders & PO PDFs.
3. **Timing User Enumeration & Brute-Force / Denial-of-Wallet:** Missing-email logins run a dummy `scrypt` verification to equalize latency (~60ms); `timingSafeEqual` protects password and JWT checks; `RateLimitGuard` throttles `/auth/*` and `/copilot/chat*`.
4. **File Upload Stored XSS, Path Traversal & Host Poisoning:** Binary magic-byte inspection accepts only genuine PNG/JPEG/WebP bytes (blocking disguised `.svg`/`.html` XSS), writes UUID filenames inside `path.resolve` containment, serves with `CSP: default-src 'none'` & `nosniff`, and validates `Host` / `X-Forwarded-Proto`.
5. **CSV Formula Injection:** String cells starting with `=`, `+`, `-`, `@`, `\t`, `\r` are neutralized with a leading `'`.
6. **POS Webhook Spoofing & Retry Double-Deduction:** Raw-body `HMAC-SHA256` signature check (`timingSafeEqual`) + transactional `UNIQUE(workspace_id, external_event_id)` idempotency table.
7. **Production Go-Live Checklist:** Configure `NODE_ENV=production`, a 64-char `JWT_SECRET`, HTTPS + `PUBLIC_API_URL` + `FRONTEND_URL`, `S3_*` / Cloudflare R2 credentials for durable container uploads, and Redis/Cloudflare WAF rate limiting if scaling horizontally past 1 API container.
