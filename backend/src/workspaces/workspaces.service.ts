import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { AuthService, slugifyWorkspaceName } from "../auth/auth.service.js";
import { DRIZZLE_DB } from "../db/db.module.js";
import {
  activityLogs,
  users,
  workspaceMembers,
  workspaces,
  type Database,
} from "../db/index.js";
import {
  PERMISSION_CATALOG,
  ROLE_DEFAULT_PERMISSIONS,
  resolveEffectivePermissions,
  type PermissionsOverride,
} from "./permissions.js";
import { resolveTimezoneFromLocation } from "./timezone.util.js";
import type {
  CreateWorkspaceInput,
  InviteMemberInput,
  PermissionsOverrideInput,
  UpdateMemberPermissionsInput,
  UpdateMemberRoleInput,
  UpdateWorkspaceInput,
} from "./workspaces.dto.js";

const uuidSchema = z.string().uuid();

function normalizeOverride(
  input?: PermissionsOverrideInput | null,
): PermissionsOverride | null {
  if (!input) return null;
  const grant = Array.from(new Set(input.grant ?? [])).sort();
  const revoke = Array.from(new Set(input.revoke ?? [])).sort();
  if (grant.length === 0 && revoke.length === 0) return null;
  return { grant, revoke };
}

@Injectable()
export class WorkspacesService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database,
    @Inject(AuthService) private readonly authService: AuthService,
  ) {}

  async createWorkspace(userId: string, input: CreateWorkspaceInput) {
    const timezone = resolveTimezoneFromLocation({
      country: input.country,
      city: input.city,
      fallbackTimezone: input.timezone,
    });

    return this.db.transaction(async (tx) => {
      const [workspace] = await tx
        .insert(workspaces)
        .values({
          name: input.name,
          slug: slugifyWorkspaceName(input.name),
          currencyCode: input.currencyCode,
          industry: input.industry ?? null,
          country: input.country ?? null,
          city: input.city ?? null,
          timezone,
          businessEmail: input.businessEmail ?? null,
          phone: input.phone ?? null,
          address: input.address ?? null,
          logoUrl: input.logoUrl ?? null,
          taxId: input.taxId ?? null,
        })
        .returning({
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
          createdAt: workspaces.createdAt,
          updatedAt: workspaces.updatedAt,
        });

      await tx.insert(workspaceMembers).values({
        workspaceId: workspace.id,
        userId,
        role: "ADMIN",
      });

      await tx.insert(activityLogs).values({
        workspaceId: workspace.id,
        actorUserId: userId,
        eventType: "WORKSPACE_CREATED",
        summary: `Created workspace "${workspace.name}"`,
        metadata: {
          currencyCode: workspace.currencyCode,
          industry: workspace.industry,
          country: workspace.country,
          city: workspace.city,
          timezone: workspace.timezone,
        },
      });

      return {
        ...workspace,
        role: "ADMIN" as const,
        permissions: resolveEffectivePermissions("ADMIN", null),
      };
    });
  }

  async updateWorkspace(
    workspaceId: string,
    actorUserId: string,
    input: UpdateWorkspaceInput,
  ) {
    return this.db.transaction(async (tx) => {
      let nextTimezone = input.timezone;

      if (
        nextTimezone === undefined &&
        (input.country !== undefined || input.city !== undefined)
      ) {
        const [current] = await tx
          .select({
            country: workspaces.country,
            city: workspaces.city,
          })
          .from(workspaces)
          .where(eq(workspaces.id, workspaceId))
          .limit(1);

        if (!current) {
          throw new NotFoundException("Workspace not found");
        }

        nextTimezone = resolveTimezoneFromLocation({
          country:
            input.country !== undefined ? input.country : current.country,
          city: input.city !== undefined ? input.city : current.city,
        });
      }

      const patchValues = {
        ...input,
        ...(nextTimezone !== undefined ? { timezone: nextTimezone } : {}),
      };
      const updatedFields = Object.keys(patchValues);

      const [updated] = await tx
        .update(workspaces)
        .set({
          ...patchValues,
          updatedAt: new Date(),
        })
        .where(eq(workspaces.id, workspaceId))
        .returning({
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
          createdAt: workspaces.createdAt,
          updatedAt: workspaces.updatedAt,
        });

      if (!updated) {
        throw new NotFoundException("Workspace not found");
      }

      await tx.insert(activityLogs).values({
        workspaceId,
        actorUserId,
        eventType: "WORKSPACE_SETTINGS_UPDATED",
        summary: `Updated workspace settings (${updatedFields.join(", ")})`,
        metadata: { updatedFields },
      });

      return updated;
    });
  }

  getPermissionsCatalog() {
    return {
      permissions: PERMISSION_CATALOG,
      roleDefaults: ROLE_DEFAULT_PERMISSIONS,
    };
  }

  async listForUser(userId: string) {
    return this.authService.listUserWorkspaces(userId);
  }

  async listMembers(workspaceId: string) {
    const rows = await this.db
      .select({
        memberId: workspaceMembers.id,
        userId: users.id,
        email: users.email,
        fullName: users.fullName,
        avatarUrl: users.avatarUrl,
        role: workspaceMembers.role,
        permissionsOverride: workspaceMembers.permissionsOverride,
        hasActivatedAccount: sql<boolean>`${users.passwordHash} IS NOT NULL`,
        invitedAt: workspaceMembers.invitedAt,
      })
      .from(workspaceMembers)
      .innerJoin(users, eq(workspaceMembers.userId, users.id))
      .where(eq(workspaceMembers.workspaceId, workspaceId))
      .orderBy(asc(workspaceMembers.invitedAt));

    return rows.map((row) => ({
      ...row,
      permissions: resolveEffectivePermissions(
        row.role,
        row.permissionsOverride,
      ),
    }));
  }

  async inviteMember(workspaceId: string, input: InviteMemberInput) {
    const normalizedEmail = input.email.trim().toLowerCase();
    const override = normalizeOverride(input.permissionsOverride);

    return this.db.transaction(async (tx) => {
      let [targetUser] = await tx
        .select()
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);

      if (!targetUser) {
        const fallbackName =
          input.fullName ?? (normalizedEmail.split("@")[0] || "Invited Member");
        [targetUser] = await tx
          .insert(users)
          .values({
            email: normalizedEmail,
            fullName: fallbackName,
            passwordHash: null,
          })
          .returning();
      }

      const [existingMembership] = await tx
        .select()
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, workspaceId),
            eq(workspaceMembers.userId, targetUser.id),
          ),
        )
        .limit(1);

      if (existingMembership) {
        throw new ConflictException(
          "This user is already a member of the workspace",
        );
      }

      const [membership] = await tx
        .insert(workspaceMembers)
        .values({
          workspaceId,
          userId: targetUser.id,
          role: input.role,
          permissionsOverride: override,
        })
        .returning();

      return {
        memberId: membership.id,
        userId: targetUser.id,
        email: targetUser.email,
        fullName: targetUser.fullName,
        role: membership.role,
        permissionsOverride: membership.permissionsOverride,
        permissions: resolveEffectivePermissions(
          membership.role,
          membership.permissionsOverride,
        ),
        hasActivatedAccount: Boolean(targetUser.passwordHash),
        invitedAt: membership.invitedAt,
      };
    });
  }

  async updateMemberRole(
    workspaceId: string,
    memberId: string,
    input: UpdateMemberRoleInput,
  ) {
    if (!uuidSchema.safeParse(memberId).success) {
      throw new BadRequestException("Invalid memberId UUID format");
    }

    return this.db.transaction(async (tx) => {
      const [member] = await tx
        .select()
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.id, memberId),
            eq(workspaceMembers.workspaceId, workspaceId),
          ),
        )
        .limit(1);

      if (!member) {
        throw new NotFoundException("Workspace member not found");
      }

      // Prevent demoting the last remaining ADMIN of a workspace
      if (member.role === "ADMIN" && input.role !== "ADMIN") {
        const admins = await tx
          .select({ id: workspaceMembers.id })
          .from(workspaceMembers)
          .where(
            and(
              eq(workspaceMembers.workspaceId, workspaceId),
              eq(workspaceMembers.role, "ADMIN"),
            ),
          );

        if (admins.length <= 1) {
          throw new BadRequestException(
            "Cannot demote the last ADMIN of a workspace. Promote another member to ADMIN first.",
          );
        }
      }

      const [updated] = await tx
        .update(workspaceMembers)
        .set({ role: input.role })
        .where(eq(workspaceMembers.id, memberId))
        .returning();

      return {
        ...updated,
        permissions: resolveEffectivePermissions(
          updated.role,
          updated.permissionsOverride,
        ),
      };
    });
  }

  async updateMemberPermissions(
    workspaceId: string,
    memberId: string,
    actorUserId: string,
    input: UpdateMemberPermissionsInput,
  ) {
    if (!uuidSchema.safeParse(memberId).success) {
      throw new BadRequestException("Invalid memberId UUID format");
    }

    const normalizedOverride = normalizeOverride(input);

    return this.db.transaction(async (tx) => {
      const [member] = await tx
        .select({
          id: workspaceMembers.id,
          userId: workspaceMembers.userId,
          role: workspaceMembers.role,
          permissionsOverride: workspaceMembers.permissionsOverride,
          email: users.email,
          fullName: users.fullName,
        })
        .from(workspaceMembers)
        .innerJoin(users, eq(workspaceMembers.userId, users.id))
        .where(
          and(
            eq(workspaceMembers.id, memberId),
            eq(workspaceMembers.workspaceId, workspaceId),
          ),
        )
        .limit(1);

      if (!member) {
        throw new NotFoundException("Workspace member not found");
      }

      const currentPermissions = resolveEffectivePermissions(
        member.role,
        member.permissionsOverride,
      );
      const nextPermissions = resolveEffectivePermissions(
        member.role,
        normalizedOverride,
      );

      // Lockout guard: prevent revoking `team:manage` from the last member who holds it
      if (
        currentPermissions.includes("team:manage") &&
        !nextPermissions.includes("team:manage")
      ) {
        const allMembers = await tx
          .select({
            id: workspaceMembers.id,
            role: workspaceMembers.role,
            permissionsOverride: workspaceMembers.permissionsOverride,
          })
          .from(workspaceMembers)
          .where(eq(workspaceMembers.workspaceId, workspaceId));

        const otherTeamManagers = allMembers.filter((m) => {
          if (m.id === member.id) return false;
          return resolveEffectivePermissions(
            m.role,
            m.permissionsOverride,
          ).includes("team:manage");
        });

        if (otherTeamManagers.length === 0) {
          throw new BadRequestException(
            "Cannot revoke 'team:manage' from the last member able to manage team permissions.",
          );
        }
      }

      const [updated] = await tx
        .update(workspaceMembers)
        .set({ permissionsOverride: normalizedOverride })
        .where(eq(workspaceMembers.id, memberId))
        .returning();

      await tx.insert(activityLogs).values({
        workspaceId,
        actorUserId,
        eventType: "MEMBER_PERMISSIONS_UPDATED",
        summary: `Updated permissions override for ${member.fullName} (${member.role})`,
        metadata: {
          memberId: member.id,
          targetUserId: member.userId,
          targetEmail: member.email,
          grant: normalizedOverride?.grant ?? [],
          revoke: normalizedOverride?.revoke ?? [],
        },
      });

      return {
        memberId: updated.id,
        userId: updated.userId,
        role: updated.role,
        permissionsOverride: updated.permissionsOverride,
        permissions: nextPermissions,
      };
    });
  }
}
