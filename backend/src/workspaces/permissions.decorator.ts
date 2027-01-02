import { SetMetadata } from "@nestjs/common";
import type { Permission } from "./permissions.js";

export const PERMISSIONS_METADATA_KEY = "stockflow:permissions";

/**
 * Restricts a workspace-scoped endpoint to callers holding ALL listed permissions
 * (computed from role defaults + per-member `permissions_override`).
 * Must be paired with `@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)`.
 */
export const RequirePermissions = (...permissions: Permission[]) =>
  SetMetadata(PERMISSIONS_METADATA_KEY, permissions);
