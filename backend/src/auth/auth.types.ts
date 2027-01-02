import type { Permission } from "../workspaces/permissions.js";

export type WorkspaceRole = "ADMIN" | "MANAGER" | "VIEWER";

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  emailVerified: boolean;
  emailVerifiedAt: Date | null;
}

export interface WorkspaceRequestContext {
  workspaceId: string;
  role: WorkspaceRole;
  permissions: Permission[];
  workspace: {
    id: string;
    name: string;
    slug: string;
    currencyCode: string;
    subscriptionTier: "STARTER" | "GROWTH" | "PRO";
  };
}

export interface AuthenticatedRequest {
  headers: Record<string, string | string[] | undefined>;
  params?: Record<string, string | undefined>;
  user?: AuthenticatedUser;
  workspaceContext?: WorkspaceRequestContext;
}
