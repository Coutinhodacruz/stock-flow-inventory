import { randomBytes } from "node:crypto";
import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { asc, eq } from "drizzle-orm";
import { DRIZZLE_DB } from "../db/db.module.js";
import {
  users,
  workspaceMembers,
  workspaces,
  type Database,
} from "../db/index.js";
import type { LoginInput, RegisterInput } from "./auth.dto.js";
import { signAccessToken } from "./jwt.util.js";
import { hashPassword, verifyPassword } from "./password.util.js";
import { resolveEffectivePermissions } from "../workspaces/permissions.js";

// Pre-computed dummy scrypt hash equalizes login latency (~60ms) when an email does not exist,
// preventing timing-based user enumeration attacks.
const DUMMY_PASSWORD_HASHPromise = hashPassword(
  "stockflow_dummy_anti_enumeration_password",
);

export function slugifyWorkspaceName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const suffix = randomBytes(3).toString("hex");
  return `${base || "workspace"}-${suffix}`;
}

@Injectable()
export class AuthService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: Database) {}

  async listUserWorkspaces(userId: string) {
    const rows = await this.db
      .select({
        id: workspaces.id,
        name: workspaces.name,
        slug: workspaces.slug,
        currencyCode: workspaces.currencyCode,
        subscriptionTier: workspaces.subscriptionTier,
        role: workspaceMembers.role,
        permissionsOverride: workspaceMembers.permissionsOverride,
        joinedAt: workspaceMembers.invitedAt,
      })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
      .where(eq(workspaceMembers.userId, userId))
      .orderBy(asc(workspaceMembers.invitedAt));

    return rows.map(({ permissionsOverride, ...row }) => ({
      ...row,
      permissions: resolveEffectivePermissions(row.role, permissionsOverride),
    }));
  }

  async register(input: RegisterInput) {
    const normalizedEmail = input.email.trim().toLowerCase();
    const passwordHash = await hashPassword(input.password);

    const [existing] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existing?.passwordHash) {
      throw new ConflictException("An account with this email already exists");
    }

    const userRecord = await this.db.transaction(async (tx) => {
      let activeUser: {
        id: string;
        email: string;
        fullName: string;
        avatarUrl: string | null;
      };

      if (existing) {
        // User was pre-invited to a team workspace before registering — activate their credentials!
        const [updated] = await tx
          .update(users)
          .set({
            passwordHash,
            fullName: input.fullName,
          })
          .where(eq(users.id, existing.id))
          .returning({
            id: users.id,
            email: users.email,
            fullName: users.fullName,
            avatarUrl: users.avatarUrl,
          });
        activeUser = updated;
      } else {
        const [created] = await tx
          .insert(users)
          .values({
            email: normalizedEmail,
            passwordHash,
            fullName: input.fullName,
          })
          .returning({
            id: users.id,
            email: users.email,
            fullName: users.fullName,
            avatarUrl: users.avatarUrl,
          });
        activeUser = created;
      }

      // Create an initial workspace unless an invited user omitted workspaceName
      const shouldCreateWorkspace = !existing || Boolean(input.workspaceName);
      if (shouldCreateWorkspace) {
        const firstName = input.fullName.split(" ")[0] || "My";
        const wsName = input.workspaceName ?? `${firstName}'s Workspace`;
        const [ws] = await tx
          .insert(workspaces)
          .values({
            name: wsName,
            slug: slugifyWorkspaceName(wsName),
            currencyCode: input.currencyCode,
          })
          .returning();

        await tx.insert(workspaceMembers).values({
          workspaceId: ws.id,
          userId: activeUser.id,
          role: "ADMIN",
        });
      }

      return activeUser;
    });

    const userWorkspaces = await this.listUserWorkspaces(userRecord.id);
    const accessToken = signAccessToken({
      sub: userRecord.id,
      email: userRecord.email,
    });

    return {
      accessToken,
      user: userRecord,
      workspaces: userWorkspaces,
    };
  }

  async login(input: LoginInput) {
    const normalizedEmail = input.email.trim().toLowerCase();
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (!user || !user.passwordHash) {
      const dummyHash = await DUMMY_PASSWORD_HASHPromise;
      await verifyPassword(input.password, dummyHash);
      throw new UnauthorizedException("Invalid email or password");
    }

    const valid = await verifyPassword(input.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException("Invalid email or password");
    }

    const userWorkspaces = await this.listUserWorkspaces(user.id);
    const accessToken = signAccessToken({
      sub: user.id,
      email: user.email,
    });

    return {
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        avatarUrl: user.avatarUrl,
      },
      workspaces: userWorkspaces,
    };
  }

  async getMe(userId: string) {
    const [user] = await this.db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        avatarUrl: users.avatarUrl,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!user) {
      throw new NotFoundException("User not found");
    }

    const userWorkspaces = await this.listUserWorkspaces(userId);
    return {
      user,
      workspaces: userWorkspaces,
    };
  }
}
