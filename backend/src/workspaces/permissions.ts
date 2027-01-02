import type { WorkspaceRole } from "../auth/auth.types.js";

/**
 * Atomic screen & action permissions for StockPulse RBAC.
 * Effective permissions = ROLE_DEFAULT_PERMISSIONS[role] + override.grant - override.revoke.
 */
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
  {
    key: "dashboard:read",
    screen: "Dashboard",
    action: "read",
    label: "View Dashboard & KPIs",
  },
  {
    key: "products:read",
    screen: "Inventory",
    action: "read",
    label: "View Products & Stock Levels",
  },
  {
    key: "products:write",
    screen: "Inventory",
    action: "write",
    label: "Create & Edit Products / Variants / Images",
  },
  {
    key: "catalog:import",
    screen: "Inventory",
    action: "write",
    label: "Bulk Import Catalog via CSV",
  },
  {
    key: "margins:read",
    screen: "Inventory & Finance",
    action: "read",
    label: "View Unit Costs & Profit Margins",
  },
  {
    key: "margins:write",
    screen: "Inventory & Finance",
    action: "write",
    label: "Set & Edit Unit Cost Prices",
  },
  {
    key: "ledger:read",
    screen: "Stock Ledger",
    action: "read",
    label: "View & Export Stock Ledger",
  },
  {
    key: "ledger:adjust",
    screen: "Stock Ledger",
    action: "write",
    label: "Record Manual Stock Adjustments",
  },
  {
    key: "sales_orders:read",
    screen: "Sales Orders",
    action: "read",
    label: "View Sales Orders & Download Invoices",
  },
  {
    key: "sales_orders:write",
    screen: "Sales Orders",
    action: "write",
    label: "Create & Transition Sales Orders",
  },
  {
    key: "purchase_orders:read",
    screen: "Purchase Orders",
    action: "read",
    label: "View Purchase Orders & Download PO PDFs",
  },
  {
    key: "purchase_orders:write",
    screen: "Purchase Orders",
    action: "write",
    label: "Create & Transition Purchase Orders",
  },
  {
    key: "suppliers:read",
    screen: "Suppliers",
    action: "read",
    label: "View Suppliers Directory",
  },
  {
    key: "suppliers:write",
    screen: "Suppliers",
    action: "write",
    label: "Create & Edit Suppliers",
  },
  {
    key: "activity:read",
    screen: "Activity Feed",
    action: "read",
    label: "View Activity Logs & Low-Stock Alerts",
  },
  {
    key: "copilot:use",
    screen: "AI Co-Pilot",
    action: "read",
    label: "Chat with AI Co-Pilot & View Documents",
  },
  {
    key: "copilot:documents:write",
    screen: "AI Co-Pilot",
    action: "write",
    label: "Upload & Delete Supplier RAG Documents",
  },
  {
    key: "team:read",
    screen: "Team & Access",
    action: "read",
    label: "View Team Members & Permissions",
  },
  {
    key: "team:manage",
    screen: "Team & Access",
    action: "write",
    label: "Invite Members & Edit Roles / Overrides",
  },
  {
    key: "settings:read",
    screen: "Settings",
    action: "read",
    label: "View Workspace Settings",
  },
  {
    key: "settings:manage",
    screen: "Settings",
    action: "write",
    label: "Edit Workspace Settings",
  },
  {
    key: "webhooks:manage",
    screen: "Integrations",
    action: "write",
    label: "Rotate POS Webhook Signing Secrets",
  },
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
  override?: {
    grant?: ReadonlyArray<string>;
    revoke?: ReadonlyArray<string>;
  } | null,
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

/**
 * Helper for services that accept either a coarse `WorkspaceRole` (e.g. DemoService)
 * or a resolved `Permission[]` array from `request.workspaceContext.permissions`.
 */
export function resolvePermissionList(
  roleOrPermissions: WorkspaceRole | ReadonlyArray<Permission>,
): ReadonlyArray<Permission> {
  return Array.isArray(roleOrPermissions)
    ? roleOrPermissions
    : ROLE_DEFAULT_PERMISSIONS[roleOrPermissions as WorkspaceRole];
}
