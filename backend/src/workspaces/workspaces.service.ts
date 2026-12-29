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
  users,
  workspaceMembers,
  workspaces,
  type Database,
} from "../db/index.js";
import type {
  CreateWorkspaceInput,
  InviteMemberInput,
  UpdateMemberRoleInput,
} from "./workspaces.dto.js";

const uuidSchema = z.string().uuid();

@Injectable()
export class WorkspacesService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database,
    @Inject(AuthService) private readonly authService: AuthService,
  ) {}

  async createWorkspace(userId: string, input: CreateWorkspaceInput) {
    return this.db.transaction(async (tx) => {
      const [workspace] = await tx
        .insert(workspaces)
        .values({
          name: input.name,
          slug: slugifyWorkspaceName(input.name),
          currencyCode: input.currencyCode,
        })
        .returning();

      await tx.insert(workspaceMembers).values({
        workspaceId: workspace.id,
        userId,
        role: "ADMIN",
      });

      return {
        ...workspace,
        role: "ADMIN" as const,
      };
    });
  }

  async listForUser(userId: string) {
    return this.authService.listUserWorkspaces(userId);
  }

  async listMembers(workspaceId: string) {
    return this.db
      .select({
        memberId: workspaceMembers.id,
        userId: users.id,
        email: users.email,
        fullName: users.fullName,
        avatarUrl: users.avatarUrl,
        role: workspaceMembers.role,
        hasActivatedAccount: sql<boolean>`${users.passwordHash} IS NOT NULL`,
        invitedAt: workspaceMembers.invitedAt,
      })
      .from(workspaceMembers)
      .innerJoin(users, eq(workspaceMembers.userId, users.id))
      .where(eq(workspaceMembers.workspaceId, workspaceId))
      .orderBy(asc(workspaceMembers.invitedAt));
  }

  async inviteMember(workspaceId: string, input: InviteMemberInput) {
    const normalizedEmail = input.email.trim().toLowerCase();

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
        })
        .returning();

      return {
        memberId: membership.id,
        userId: targetUser.id,
        email: targetUser.email,
        fullName: targetUser.fullName,
        role: membership.role,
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

      return updated;
    });
  }
}
