import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type {
  AuthenticatedRequest,
  WorkspaceRole,
} from "../auth/auth.types.js";
import { DRIZZLE_DB } from "../db/db.module.js";
import {
  workspaceMembers,
  workspaces,
  type Database,
} from "../db/index.js";
import {
  resolveEffectivePermissions,
  type Permission,
} from "./permissions.js";
import { PERMISSIONS_METADATA_KEY } from "./permissions.decorator.js";
import { ROLES_METADATA_KEY } from "./roles.decorator.js";

const uuidSchema = z.string().uuid();

@Injectable()
export class WorkspaceAccessGuard implements CanActivate {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user) {
      throw new UnauthorizedException("Authentication required");
    }

    const headerVal = request.headers["x-workspace-id"];
    const headerWorkspaceId = Array.isArray(headerVal)
      ? headerVal[0]
      : headerVal;
    const rawWorkspaceId =
      request.params?.workspaceId ?? headerWorkspaceId?.trim();

    if (!rawWorkspaceId) {
      throw new BadRequestException(
        "Workspace ID is required via :workspaceId route param or x-workspace-id header",
      );
    }

    const parsedId = uuidSchema.safeParse(rawWorkspaceId);
    if (!parsedId.success) {
      throw new BadRequestException("Invalid workspaceId UUID format");
    }

    const workspaceId = parsedId.data;

    // Strict multi-tenant isolation check: user MUST be a member of this workspace
    const [membership] = await this.db
      .select({
        role: workspaceMembers.role,
        permissionsOverride: workspaceMembers.permissionsOverride,
        workspace: {
          id: workspaces.id,
          name: workspaces.name,
          slug: workspaces.slug,
          currencyCode: workspaces.currencyCode,
          subscriptionTier: workspaces.subscriptionTier,
          industry: workspaces.industry,
          country: workspaces.country,
          city: workspaces.city,
          timezone: workspaces.timezone,
          businessEmail: workspaces.businessEmail,
          phone: workspaces.phone,
          address: workspaces.address,
          logoUrl: workspaces.logoUrl,
          taxId: workspaces.taxId,
        },
      })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspaceId),
          eq(workspaceMembers.userId, request.user.id),
        ),
      )
      .limit(1);

    if (!membership) {
      throw new ForbiddenException("You do not have access to this workspace");
    }

    const effectivePermissions = resolveEffectivePermissions(
      membership.role,
      membership.permissionsOverride,
    );

    // Optional coarse RBAC role check via @Roles('ADMIN', 'MANAGER', ...)
    const requiredRoles = this.reflector.getAllAndOverride<
      WorkspaceRole[] | undefined
    >(ROLES_METADATA_KEY, [context.getHandler(), context.getClass()]);

    if (
      requiredRoles &&
      requiredRoles.length > 0 &&
      !requiredRoles.includes(membership.role)
    ) {
      throw new ForbiddenException(
        `Insufficient permissions: requires role ${requiredRoles.join(" or ")} (your role: ${membership.role})`,
      );
    }

    // Fine-grained permission check via @RequirePermissions(...)
    const requiredPermissions = this.reflector.getAllAndOverride<
      Permission[] | undefined
    >(PERMISSIONS_METADATA_KEY, [context.getHandler(), context.getClass()]);

    if (requiredPermissions && requiredPermissions.length > 0) {
      const missingPermissions = requiredPermissions.filter(
        (perm) => !effectivePermissions.includes(perm),
      );
      if (missingPermissions.length > 0) {
        throw new ForbiddenException(
          `Missing required permission(s): ${missingPermissions.join(", ")} (your role: ${membership.role})`,
        );
      }
    }

    request.workspaceContext = {
      workspaceId,
      role: membership.role,
      permissions: effectivePermissions,
      workspace: membership.workspace,
    };

    return true;
  }
}
