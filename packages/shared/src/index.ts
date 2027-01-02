/**
 * StockPulse (`@stockflow/shared`) — Shared TypeScript contracts, domain enums,
 * order state machine transitions, and minor-unit currency utilities across frontend & backend.
 */

export const WORKSPACE_ROLES = ["ADMIN", "MANAGER", "VIEWER"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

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
  role: WorkspaceRole;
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
