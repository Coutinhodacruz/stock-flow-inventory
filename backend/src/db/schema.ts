import { relations, sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
  vector,
} from "drizzle-orm/pg-core";

// ---------------------------------------------------------------------------
// 1. PostgreSQL Enums
// ---------------------------------------------------------------------------

export const workspaceRoleEnum = pgEnum("workspace_role", [
  "ADMIN",
  "MANAGER",
  "VIEWER",
]);

export const subscriptionTierEnum = pgEnum("subscription_tier", [
  "STARTER",
  "GROWTH",
  "PRO",
]);

export const stockMovementTypeEnum = pgEnum("stock_movement_type", [
  "IN",
  "OUT",
  "ADJUSTMENT",
]);

export const stockReferenceTypeEnum = pgEnum("stock_reference_type", [
  "SALES_ORDER",
  "PURCHASE_ORDER",
  "MANUAL",
]);

export const orderStatusEnum = pgEnum("order_status", [
  "DRAFT",
  "CONFIRMED",
  "FULFILLED",
  "CANCELLED",
]);

export const orderTypeEnum = pgEnum("order_type", [
  "SALES_ORDER",
  "PURCHASE_ORDER",
]);

export const salesChannelEnum = pgEnum("sales_channel", [
  "DIRECT",
  "WHATSAPP",
  "INSTAGRAM",
  "TIKTOK",
  "WALK_IN",
  "OTHER",
]);

// ---------------------------------------------------------------------------
// 2. Multi-Tenancy & Access Control (Workspaces, Users, Memberships)
// ---------------------------------------------------------------------------

export const workspaces = pgTable("workspaces", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  currencyCode: varchar("currency_code", { length: 3 })
    .notNull()
    .default("NGN"),
  subscriptionTier: subscriptionTierEnum("subscription_tier")
    .notNull()
    .default("STARTER"),
  industry: text("industry"),
  country: text("country"),
  city: text("city"),
  timezone: text("timezone").notNull().default("UTC"),
  businessEmail: text("business_email"),
  phone: text("phone"),
  address: text("address"),
  logoUrl: text("logo_url"),
  taxId: text("tax_id"),
  /** HMAC-SHA256 signing secret for external POS / barcode webhook ingestion */
  webhookSecret: text("webhook_secret"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  /** External provider ID (e.g. Clerk user_xxx), nullable for local/demo seeds */
  externalAuthId: text("external_auth_id").unique(),
  email: text("email").notNull().unique(),
  /** scrypt password hash (salt:hash), nullable for invited-but-unregistered or OAuth users */
  passwordHash: text("password_hash"),
  /** Timestamp when the user proved ownership of their email via single-use verification token */
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
  fullName: text("full_name").notNull(),
  avatarUrl: text("avatar_url"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const emailVerificationTokens = pgTable(
  "email_verification_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** SHA-256 hex digest of the raw base64url token — plaintext token is NEVER stored */
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("email_verification_tokens_user_idx").on(t.userId)],
);

export const workspaceMembers = pgTable(
  "workspace_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: workspaceRoleEnum("role").notNull().default("VIEWER"),
    /** Optional per-member permission overrides layered on top of role defaults */
    permissionsOverride: jsonb("permissions_override")
      .$type<{ grant?: string[]; revoke?: string[] } | null>()
      .default(null),
    invitedAt: timestamp("invited_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("workspace_members_workspace_user_uniq").on(t.workspaceId, t.userId),
    index("workspace_members_user_idx").on(t.userId),
  ],
);

// ---------------------------------------------------------------------------
// 3. Catalog & Suppliers (Products, Variants, Suppliers)
// ---------------------------------------------------------------------------

export const products = pgTable(
  "products",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    category: text("category"),
    imageUrl: text("image_url"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("products_workspace_active_idx").on(t.workspaceId, t.isActive),
    index("products_workspace_category_idx").on(t.workspaceId, t.category),
  ],
);

export const productVariants = pgTable(
  "product_variants",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    sku: text("sku").notNull(),
    /** Flexible variant attributes, e.g. { size: "L", color: "Black" } */
    attributes: jsonb("attributes")
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    /** Stored in minor currency units (kobo for NGN, cents for USD) — never floats! */
    costPriceMinor: bigint("cost_price_minor", { mode: "number" })
      .notNull()
      .default(0),
    sellingPriceMinor: bigint("selling_price_minor", { mode: "number" })
      .notNull()
      .default(0),
    lowStockThreshold: integer("low_stock_threshold").notNull().default(5),
    /** Cached stock count — MUST only change inside a stock_ledger transaction */
    currentStock: integer("current_stock").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("product_variants_workspace_sku_uniq").on(t.workspaceId, t.sku),
    index("product_variants_workspace_product_idx").on(
      t.workspaceId,
      t.productId,
    ),
    check(
      "product_variants_non_negative_prices_and_stock",
      sql`${t.costPriceMinor} >= 0 AND ${t.sellingPriceMinor} >= 0 AND ${t.currentStock} >= 0 AND ${t.lowStockThreshold} >= 0`,
    ),
  ],
);

export const suppliers = pgTable(
  "suppliers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    contactEmail: text("contact_email"),
    phone: text("phone"),
    address: text("address"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("suppliers_workspace_idx").on(t.workspaceId)],
);

// ---------------------------------------------------------------------------
// 4. Immutable Stock Ledger (Append-Only Audit Trail)
// ---------------------------------------------------------------------------

export const stockLedger = pgTable(
  "stock_ledger",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** RESTRICT prevents deleting a variant that already has ledger history */
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "restrict" }),
    movementType: stockMovementTypeEnum("movement_type").notNull(),
    /** Signed delta (+N for IN, -N for OUT, +/-N for ADJUSTMENT) */
    quantityDelta: integer("quantity_delta").notNull(),
    balanceAfter: integer("balance_after").notNull(),
    referenceType: stockReferenceTypeEnum("reference_type").notNull(),
    referenceId: uuid("reference_id"),
    note: text("note"),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    // Composite keyset/cursor pagination index for 100,000+ ledger rows
    index("stock_ledger_workspace_created_idx").on(
      t.workspaceId,
      t.createdAt.desc(),
      t.id.desc(),
    ),
    index("stock_ledger_workspace_variant_created_idx").on(
      t.workspaceId,
      t.variantId,
      t.createdAt.desc(),
    ),
    check(
      "stock_ledger_valid_delta_and_balance",
      sql`${t.quantityDelta} <> 0 AND ${t.balanceAfter} >= 0`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// 5. Sales & Purchase Orders + Line Items
// ---------------------------------------------------------------------------

export const salesOrders = pgTable(
  "sales_orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    orderNumber: text("order_number").notNull(),
    partyName: text("party_name").notNull(),
    partyEmail: text("party_email"),
    status: orderStatusEnum("status").notNull().default("DRAFT"),
    channel: salesChannelEnum("channel").notNull().default("DIRECT"),
    totalAmountMinor: bigint("total_amount_minor", { mode: "number" })
      .notNull()
      .default(0),
    notes: text("notes"),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("sales_orders_workspace_number_uniq").on(
      t.workspaceId,
      t.orderNumber,
    ),
    index("sales_orders_workspace_status_idx").on(t.workspaceId, t.status),
    index("sales_orders_workspace_channel_idx").on(t.workspaceId, t.channel),
    check(
      "sales_orders_non_negative_total",
      sql`${t.totalAmountMinor} >= 0`,
    ),
  ],
);

export const purchaseOrders = pgTable(
  "purchase_orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    orderNumber: text("order_number").notNull(),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "restrict" }),
    status: orderStatusEnum("status").notNull().default("DRAFT"),
    channel: salesChannelEnum("channel").notNull().default("DIRECT"),
    totalAmountMinor: bigint("total_amount_minor", { mode: "number" })
      .notNull()
      .default(0),
    notes: text("notes"),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("purchase_orders_workspace_number_uniq").on(
      t.workspaceId,
      t.orderNumber,
    ),
    index("purchase_orders_workspace_status_idx").on(t.workspaceId, t.status),
    check(
      "purchase_orders_non_negative_total",
      sql`${t.totalAmountMinor} >= 0`,
    ),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    orderId: uuid("order_id").notNull(),
    orderType: orderTypeEnum("order_type").notNull(),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "restrict" }),
    quantity: integer("quantity").notNull(),
    unitPriceMinor: bigint("unit_price_minor", { mode: "number" }).notNull(),
  },
  (t) => [
    index("order_items_workspace_order_idx").on(
      t.workspaceId,
      t.orderType,
      t.orderId,
    ),
    check(
      "order_items_positive_qty_and_non_negative_price",
      sql`${t.quantity} > 0 AND ${t.unitPriceMinor} >= 0`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// 6. AI Inventory Co-Pilot Documents (pgvector RAG)
// ---------------------------------------------------------------------------

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    fileName: text("file_name").notNull(),
    chunkIndex: integer("chunk_index").notNull(),
    contentText: text("content_text").notNull(),
    embedding: vector("embedding", { dimensions: 1536 }),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("documents_workspace_file_idx").on(t.workspaceId, t.fileName),
    index("documents_embedding_hnsw_idx").using(
      "hnsw",
      t.embedding.op("vector_cosine_ops"),
    ),
  ],
);

// ---------------------------------------------------------------------------
// 6.5 Live Activity Feed & Idempotent POS Webhooks
// ---------------------------------------------------------------------------

export const activityLogs = pgTable(
  "activity_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    actorUserId: uuid("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    eventType: text("event_type").notNull(),
    summary: text("summary").notNull(),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("activity_logs_workspace_created_idx").on(
      t.workspaceId,
      t.createdAt.desc(),
    ),
  ],
);

export const webhookEvents = pgTable(
  "webhook_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** Provider idempotency key to prevent duplicate POS deductions on retries */
    externalEventId: text("external_event_id").notNull(),
    eventType: text("event_type").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    processedAt: timestamp("processed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("webhook_events_workspace_external_id_uniq").on(
      t.workspaceId,
      t.externalEventId,
    ),
  ],
);

// ---------------------------------------------------------------------------
// 7. Drizzle Relational Definitions (for ergonomic db.query.* joins)
// ---------------------------------------------------------------------------

export const workspacesRelations = relations(workspaces, ({ many }) => ({
  members: many(workspaceMembers),
  products: many(products),
  variants: many(productVariants),
  suppliers: many(suppliers),
  ledgerEntries: many(stockLedger),
  salesOrders: many(salesOrders),
  purchaseOrders: many(purchaseOrders),
  documents: many(documents),
}));

export const usersRelations = relations(users, ({ many }) => ({
  memberships: many(workspaceMembers),
  emailVerificationTokens: many(emailVerificationTokens),
}));

export const emailVerificationTokensRelations = relations(
  emailVerificationTokens,
  ({ one }) => ({
    user: one(users, {
      fields: [emailVerificationTokens.userId],
      references: [users.id],
    }),
  }),
);

export const workspaceMembersRelations = relations(
  workspaceMembers,
  ({ one }) => ({
    workspace: one(workspaces, {
      fields: [workspaceMembers.workspaceId],
      references: [workspaces.id],
    }),
    user: one(users, {
      fields: [workspaceMembers.userId],
      references: [users.id],
    }),
  }),
);

export const productsRelations = relations(products, ({ one, many }) => ({
  workspace: one(workspaces, {
    fields: [products.workspaceId],
    references: [workspaces.id],
  }),
  variants: many(productVariants),
}));

export const productVariantsRelations = relations(
  productVariants,
  ({ one, many }) => ({
    workspace: one(workspaces, {
      fields: [productVariants.workspaceId],
      references: [workspaces.id],
    }),
    product: one(products, {
      fields: [productVariants.productId],
      references: [products.id],
    }),
    ledgerEntries: many(stockLedger),
  }),
);

export const suppliersRelations = relations(suppliers, ({ one, many }) => ({
  workspace: one(workspaces, {
    fields: [suppliers.workspaceId],
    references: [workspaces.id],
  }),
  purchaseOrders: many(purchaseOrders),
}));

export const stockLedgerRelations = relations(stockLedger, ({ one }) => ({
  workspace: one(workspaces, {
    fields: [stockLedger.workspaceId],
    references: [workspaces.id],
  }),
  variant: one(productVariants, {
    fields: [stockLedger.variantId],
    references: [productVariants.id],
  }),
  author: one(users, {
    fields: [stockLedger.createdBy],
    references: [users.id],
  }),
}));

export const salesOrdersRelations = relations(salesOrders, ({ one }) => ({
  workspace: one(workspaces, {
    fields: [salesOrders.workspaceId],
    references: [workspaces.id],
  }),
  author: one(users, {
    fields: [salesOrders.createdBy],
    references: [users.id],
  }),
}));

export const purchaseOrdersRelations = relations(purchaseOrders, ({ one }) => ({
  workspace: one(workspaces, {
    fields: [purchaseOrders.workspaceId],
    references: [workspaces.id],
  }),
  supplier: one(suppliers, {
    fields: [purchaseOrders.supplierId],
    references: [suppliers.id],
  }),
  author: one(users, {
    fields: [purchaseOrders.createdBy],
    references: [users.id],
  }),
}));

export const documentsRelations = relations(documents, ({ one }) => ({
  workspace: one(workspaces, {
    fields: [documents.workspaceId],
    references: [workspaces.id],
  }),
}));
