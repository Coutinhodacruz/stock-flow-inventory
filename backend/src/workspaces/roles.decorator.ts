import { SetMetadata } from "@nestjs/common";
import type { WorkspaceRole } from "../auth/auth.types.js";

export const ROLES_METADATA_KEY = "stockflow:roles";

/**
 * Restricts a workspace-scoped endpoint to specific member roles.
 * Must be paired with `@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)`.
 */
export const Roles = (...roles: WorkspaceRole[]) =>
  SetMetadata(ROLES_METADATA_KEY, roles);
