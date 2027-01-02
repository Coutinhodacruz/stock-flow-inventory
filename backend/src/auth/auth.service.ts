import { randomBytes } from "node:crypto";
import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { DRIZZLE_DB } from "../db/db.module.js";
import {
  emailVerificationTokens,
  users,
  workspaceMembers,
  workspaces,
  type Database,
} from "../db/index.js";
import type {
  LoginInput,
  RegisterInput,
  ResendVerificationInput,
  VerifyEmailInput,
} from "./auth.dto.js";
import {
  generateVerificationToken,
  hashVerificationToken,
} from "./email-verification.util.js";
import { EmailService } from "./email.service.js";
import { signAccessToken } from "./jwt.util.js";
import { hashPassword, verifyPassword } from "./password.util.js";
import { resolveEffectivePermissions } from "../workspaces/permissions.js";
import { resolveTimezoneFromLocation } from "../workspaces/timezone.util.js";

const VERIFICATION_TOKEN_TTL_HOURS = 24;
const RESEND_COOLDOWN_MS = 60_000;
const GENERIC_RESEND_MESSAGE =
  "If an unverified account exists for that email, a verification link has been sent.";

export type OnboardingStep =
  | "VERIFY_EMAIL"
  | "CREATE_WORKSPACE"
  | "DASHBOARD";

export function resolveOnboardingStep(params: {
  emailVerified: boolean;
  workspacesCount: number;
}): OnboardingStep {
  if (!params.emailVerified) return "VERIFY_EMAIL";
  if (params.workspacesCount === 0) return "CREATE_WORKSPACE";
  return "DASHBOARD";
}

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
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database,
    @Inject(EmailService) private readonly emailService: EmailService,
  ) {}

  private async issueVerificationToken(
    userId: string,
    email: string,
    fullName: string,
    options: { enforceCooldown?: boolean; throwOnProviderError?: boolean } = {},
  ): Promise<{ sent: boolean; provider: "resend" | "dev-log" | "failed" }> {
    const now = new Date();

    if (options.enforceCooldown) {
      const [latest] = await this.db
        .select({ createdAt: emailVerificationTokens.createdAt })
        .from(emailVerificationTokens)
        .where(eq(emailVerificationTokens.userId, userId))
        .orderBy(desc(emailVerificationTokens.createdAt))
        .limit(1);

      if (latest) {
        const elapsedMs = now.getTime() - latest.createdAt.getTime();
        if (elapsedMs < RESEND_COOLDOWN_MS) {
          const retryAfterSeconds = Math.max(
            1,
            Math.ceil((RESEND_COOLDOWN_MS - elapsedMs) / 1000),
          );
          throw new HttpException(
            {
              statusCode: HttpStatus.TOO_MANY_REQUESTS,
              message: "Please wait before requesting another verification email.",
              retryAfterSeconds,
            },
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
      }
    }

    const { rawToken, tokenHash } = generateVerificationToken();
    const expiresAt = new Date(
      now.getTime() + VERIFICATION_TOKEN_TTL_HOURS * 3_600_000,
    );

    await this.db.transaction(async (tx) => {
      // Invalidate any previous unused tokens for this user
      await tx
        .update(emailVerificationTokens)
        .set({ usedAt: now })
        .where(
          and(
            eq(emailVerificationTokens.userId, userId),
            isNull(emailVerificationTokens.usedAt),
          ),
        );

      await tx.insert(emailVerificationTokens).values({
        userId,
        tokenHash,
        expiresAt,
      });
    });

    try {
      const result = await this.emailService.sendVerificationEmail({
        to: email,
        fullName,
        rawToken,
        expiresInHours: VERIFICATION_TOKEN_TTL_HOURS,
      });
      return { sent: result.sent, provider: result.provider };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `Failed to send verification email to ${email}: ${message}`,
      );
      if (options.throwOnProviderError) {
        throw new BadGatewayException(
          "Failed to send verification email via email provider",
        );
      }
      return { sent: false, provider: "failed" };
    }
  }

  async listUserWorkspaces(userId: string) {
    const rows = await this.db
      .select({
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
        emailVerifiedAt: Date | null;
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
            emailVerifiedAt: users.emailVerifiedAt,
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
            emailVerifiedAt: users.emailVerifiedAt,
          });
        activeUser = created;
      }

      // Standard flow is Register -> Verify Email -> Create Workspace (POST /workspaces).
      // Only create an initial workspace inline if the caller explicitly supplies `workspaceName`.
      const shouldCreateWorkspace = Boolean(input.workspaceName);
      if (shouldCreateWorkspace) {
        const firstName = input.fullName.split(" ")[0] || "My";
        const wsName = input.workspaceName ?? `${firstName}'s Workspace`;
        const [ws] = await tx
          .insert(workspaces)
          .values({
            name: wsName,
            slug: slugifyWorkspaceName(wsName),
            currencyCode: input.currencyCode,
            industry: input.industry ?? null,
            country: input.country ?? null,
            city: input.city ?? null,
            timezone: resolveTimezoneFromLocation({
              country: input.country,
              city: input.city,
              fallbackTimezone: input.timezone,
            }),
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

    let verificationEmailSent = false;
    if (!userRecord.emailVerifiedAt) {
      const dispatch = await this.issueVerificationToken(
        userRecord.id,
        userRecord.email,
        userRecord.fullName,
        { enforceCooldown: false, throwOnProviderError: false },
      );
      verificationEmailSent = dispatch.sent;
    }

    const userWorkspaces = await this.listUserWorkspaces(userRecord.id);
    const accessToken = signAccessToken({
      sub: userRecord.id,
      email: userRecord.email,
    });

    return {
      accessToken,
      user: {
        ...userRecord,
        emailVerified: Boolean(userRecord.emailVerifiedAt),
      },
      workspaces: userWorkspaces,
      verificationEmailSent,
      nextStep: resolveOnboardingStep({
        emailVerified: Boolean(userRecord.emailVerifiedAt),
        workspacesCount: userWorkspaces.length,
      }),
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

    if (
      process.env.REQUIRE_EMAIL_VERIFICATION === "true" &&
      !user.emailVerifiedAt
    ) {
      throw new ForbiddenException(
        "Please verify your email address before signing in.",
      );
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
        emailVerified: Boolean(user.emailVerifiedAt),
        emailVerifiedAt: user.emailVerifiedAt,
      },
      workspaces: userWorkspaces,
      nextStep: resolveOnboardingStep({
        emailVerified: Boolean(user.emailVerifiedAt),
        workspacesCount: userWorkspaces.length,
      }),
    };
  }

  async getMe(userId: string) {
    const [user] = await this.db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        avatarUrl: users.avatarUrl,
        emailVerifiedAt: users.emailVerifiedAt,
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
      user: {
        ...user,
        emailVerified: Boolean(user.emailVerifiedAt),
      },
      workspaces: userWorkspaces,
      nextStep: resolveOnboardingStep({
        emailVerified: Boolean(user.emailVerifiedAt),
        workspacesCount: userWorkspaces.length,
      }),
    };
  }

  async verifyEmail(input: VerifyEmailInput) {
    const tokenHash = hashVerificationToken(input.token);
    const now = new Date();

    const verifiedResult = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          tokenId: emailVerificationTokens.id,
          userId: emailVerificationTokens.userId,
          expiresAt: emailVerificationTokens.expiresAt,
          usedAt: emailVerificationTokens.usedAt,
          userEmail: users.email,
          userEmailVerifiedAt: users.emailVerifiedAt,
        })
        .from(emailVerificationTokens)
        .innerJoin(users, eq(emailVerificationTokens.userId, users.id))
        .where(eq(emailVerificationTokens.tokenHash, tokenHash))
        .limit(1);

      if (!row || row.usedAt !== null || row.expiresAt.getTime() <= now.getTime()) {
        throw new BadRequestException(
          "Invalid or expired email verification token",
        );
      }

      // Mark all unused verification tokens for this user as consumed (single-use)
      await tx
        .update(emailVerificationTokens)
        .set({ usedAt: now })
        .where(
          and(
            eq(emailVerificationTokens.userId, row.userId),
            isNull(emailVerificationTokens.usedAt),
          ),
        );

      const emailVerifiedAt = row.userEmailVerifiedAt ?? now;
      await tx
        .update(users)
        .set({ emailVerifiedAt })
        .where(eq(users.id, row.userId));

      return {
        userId: row.userId,
        email: row.userEmail,
        emailVerifiedAt,
      };
    });

    const userWorkspaces = await this.listUserWorkspaces(verifiedResult.userId);
    return {
      verified: true,
      email: verifiedResult.email,
      emailVerifiedAt: verifiedResult.emailVerifiedAt,
      nextStep: resolveOnboardingStep({
        emailVerified: true,
        workspacesCount: userWorkspaces.length,
      }),
    };
  }

  async resendVerificationByEmail(input: ResendVerificationInput) {
    const normalizedEmail = input.email.trim().toLowerCase();
    const [user] = await this.db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        passwordHash: users.passwordHash,
        emailVerifiedAt: users.emailVerifiedAt,
      })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    // Anti-enumeration: always return the exact same 200 response
    if (user && user.passwordHash && !user.emailVerifiedAt) {
      try {
        await this.issueVerificationToken(user.id, user.email, user.fullName, {
          enforceCooldown: true,
          throwOnProviderError: false,
        });
      } catch (err) {
        // Silently suppress cooldown 429 on public endpoint to prevent account-state probing
        if (
          !(err instanceof HttpException) ||
          err.getStatus() !== HttpStatus.TOO_MANY_REQUESTS
        ) {
          throw err;
        }
      }
    }

    return { message: GENERIC_RESEND_MESSAGE };
  }

  async resendVerificationForUser(userId: string) {
    const [user] = await this.db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        emailVerifiedAt: users.emailVerifiedAt,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!user) {
      throw new NotFoundException("User not found");
    }

    if (user.emailVerifiedAt) {
      return {
        alreadyVerified: true,
        sent: false,
        message: "Your email address is already verified.",
      };
    }

    const result = await this.issueVerificationToken(
      user.id,
      user.email,
      user.fullName,
      { enforceCooldown: true, throwOnProviderError: true },
    );

    return {
      alreadyVerified: false,
      sent: result.sent,
      provider: result.provider,
      message: "Verification email sent.",
    };
  }
}
