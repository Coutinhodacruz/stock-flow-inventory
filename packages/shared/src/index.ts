/**
 * StockPulse (`@stockflow/shared`) — Shared TypeScript contracts, domain enums,
 * order state machine transitions, and minor-unit currency utilities across frontend & backend.
 */

export const WORKSPACE_ROLES = ["ADMIN", "MANAGER", "VIEWER"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export const ONBOARDING_STEPS = [
  "VERIFY_EMAIL",
  "CREATE_WORKSPACE",
  "DASHBOARD",
] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

// ---------------------------------------------------------------------------
// Fine-Grained Permission-Based RBAC (Role Defaults + Per-Member Overrides)
// ---------------------------------------------------------------------------

export const PERMISSIONS = [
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
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export interface PermissionsOverride {
  grant?: Permission[];
  revoke?: Permission[];
}

export interface PermissionCatalogItem {
  key: Permission;
  screen: string;
  action: "read" | "write";
  label: string;
}

export const PERMISSION_CATALOG: ReadonlyArray<PermissionCatalogItem> = [
  { key: "dashboard:read", screen: "Dashboard", action: "read", label: "View Dashboard & KPIs" },
  { key: "products:read", screen: "Inventory", action: "read", label: "View Products & Stock Levels" },
  { key: "products:write", screen: "Inventory", action: "write", label: "Create & Edit Products / Variants / Images" },
  { key: "catalog:import", screen: "Inventory", action: "write", label: "Bulk Import Catalog via CSV" },
  { key: "margins:read", screen: "Inventory & Finance", action: "read", label: "View Unit Costs & Profit Margins" },
  { key: "margins:write", screen: "Inventory & Finance", action: "write", label: "Set & Edit Unit Cost Prices" },
  { key: "ledger:read", screen: "Stock Ledger", action: "read", label: "View & Export Stock Ledger" },
  { key: "ledger:adjust", screen: "Stock Ledger", action: "write", label: "Record Manual Stock Adjustments" },
  { key: "sales_orders:read", screen: "Sales Orders", action: "read", label: "View Sales Orders & Download Invoices" },
  { key: "sales_orders:write", screen: "Sales Orders", action: "write", label: "Create & Transition Sales Orders" },
  { key: "purchase_orders:read", screen: "Purchase Orders", action: "read", label: "View Purchase Orders & Download PO PDFs" },
  { key: "purchase_orders:write", screen: "Purchase Orders", action: "write", label: "Create & Transition Purchase Orders" },
  { key: "suppliers:read", screen: "Suppliers", action: "read", label: "View Suppliers Directory" },
  { key: "suppliers:write", screen: "Suppliers", action: "write", label: "Create & Edit Suppliers" },
  { key: "activity:read", screen: "Activity Feed", action: "read", label: "View Activity Logs & Low-Stock Alerts" },
  { key: "copilot:use", screen: "AI Co-Pilot", action: "read", label: "Chat with AI Co-Pilot & View Documents" },
  { key: "copilot:documents:write", screen: "AI Co-Pilot", action: "write", label: "Upload & Delete Supplier RAG Documents" },
  { key: "team:read", screen: "Team & Access", action: "read", label: "View Team Members & Permissions" },
  { key: "team:manage", screen: "Team & Access", action: "write", label: "Invite Members & Edit Roles / Overrides" },
  { key: "settings:read", screen: "Settings", action: "read", label: "View Workspace Settings" },
  { key: "settings:manage", screen: "Settings", action: "write", label: "Edit Workspace Settings" },
  { key: "webhooks:manage", screen: "Integrations", action: "write", label: "Rotate POS Webhook Signing Secrets" },
];

export const ROLE_DEFAULT_PERMISSIONS: Record<
  WorkspaceRole,
  ReadonlyArray<Permission>
> = {
  ADMIN: [...PERMISSIONS],
  MANAGER: [
    "dashboard:read",
    "products:read",
    "products:write",
    "catalog:import",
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
  ],
  VIEWER: [
    "dashboard:read",
    "products:read",
    "ledger:read",
    "sales_orders:read",
    "suppliers:read",
    "activity:read",
    "copilot:use",
  ],
};

const VALID_PERMISSION_SET = new Set<string>(PERMISSIONS);

export function resolveEffectivePermissions(
  role: WorkspaceRole,
  override?: { grant?: ReadonlyArray<string>; revoke?: ReadonlyArray<string> } | null,
): Permission[] {
  const effective = new Set<Permission>(ROLE_DEFAULT_PERMISSIONS[role] ?? []);
  if (override?.grant) {
    for (const key of override.grant) {
      if (VALID_PERMISSION_SET.has(key)) {
        effective.add(key as Permission);
      }
    }
  }
  if (override?.revoke) {
    for (const key of override.revoke) {
      if (VALID_PERMISSION_SET.has(key)) {
        effective.delete(key as Permission);
      }
    }
  }
  return Array.from(effective).sort();
}

export function hasPermission(
  permissions: ReadonlyArray<Permission>,
  permission: Permission,
): boolean {
  return permissions.includes(permission);
}

export const SUBSCRIPTION_TIERS = ["STARTER", "GROWTH", "PRO"] as const;
export type SubscriptionTier = (typeof SUBSCRIPTION_TIERS)[number];

export const STOCK_MOVEMENT_TYPES = ["IN", "OUT", "ADJUSTMENT"] as const;
export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];

export const STOCK_REFERENCE_TYPES = [
  "SALES_ORDER",
  "PURCHASE_ORDER",
  "MANUAL",
] as const;
export type StockReferenceType = (typeof STOCK_REFERENCE_TYPES)[number];

export const ORDER_STATUSES = [
  "DRAFT",
  "CONFIRMED",
  "FULFILLED",
  "CANCELLED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const SALES_CHANNELS = [
  "DIRECT",
  "WHATSAPP",
  "INSTAGRAM",
  "TIKTOK",
  "WALK_IN",
  "OTHER",
] as const;
export type SalesChannel = (typeof SALES_CHANNELS)[number];

export const ALLOWED_ORDER_TRANSITIONS: Record<
  OrderStatus,
  ReadonlyArray<OrderStatus>
> = {
  DRAFT: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["FULFILLED", "CANCELLED"],
  FULFILLED: [],
  CANCELLED: [],
};

// ---------------------------------------------------------------------------
// Minor-Unit Currency Helpers (kobo for NGN, cents for USD — never floats)
// ---------------------------------------------------------------------------

export function toMinorUnits(majorAmount: number): number {
  if (!Number.isFinite(majorAmount) || majorAmount < 0) {
    throw new Error(`Invalid major currency amount: ${majorAmount}`);
  }
  return Math.round(majorAmount * 100);
}

export function fromMinorUnits(amountMinor: number): number {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
    throw new Error(`Invalid minor currency integer: ${amountMinor}`);
  }
  return amountMinor / 100;
}

export function formatMinorMoney(
  amountMinor: number,
  currencyCode = "NGN",
): string {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
    throw new Error(`Invalid minor currency integer: ${amountMinor}`);
  }
  const code = currencyCode.toUpperCase();
  const locale = code === "NGN" ? "en-NG" : "en-US";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: code,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amountMinor / 100);
}

// ---------------------------------------------------------------------------
// Shared API DTO Contracts
// ---------------------------------------------------------------------------

export interface WorkspaceSummaryDto {
  id: string;
  name: string;
  slug: string;
  currencyCode: string;
  subscriptionTier: SubscriptionTier;
  industry?: string | null;
  country?: string | null;
  city?: string | null;
  timezone?: string;
  businessEmail?: string | null;
  phone?: string | null;
  address?: string | null;
  logoUrl?: string | null;
  taxId?: string | null;
  role: WorkspaceRole;
  permissions: Permission[];
}

export interface ProductVariantDto {
  id: string;
  workspaceId: string;
  productId: string;
  sku: string;
  attributes: Record<string, string>;
  /** Null when caller role is MANAGER or VIEWER (profit-margin privacy) */
  costPriceMinor: number | null;
  sellingPriceMinor: number;
  unitMarginMinor: number | null;
  lowStockThreshold: number;
  currentStock: number;
  isLowStock: boolean;
}

export interface ProductDto {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  category: string | null;
  imageUrl: string | null;
  isActive: boolean;
  variants: ProductVariantDto[];
}

export interface StockLedgerEntryDto {
  id: string;
  workspaceId: string;
  variantId: string;
  sku: string;
  productName: string;
  movementType: StockMovementType;
  quantityDelta: number;
  balanceAfter: number;
  referenceType: StockReferenceType;
  referenceId: string | null;
  note: string | null;
  createdByName: string | null;
  createdAt: string;
}

export interface CopilotCitationDto {
  documentId: string;
  fileName: string;
  chunkIndex: number;
  similarity: number;
  excerpt: string;
}
