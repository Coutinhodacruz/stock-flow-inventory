import "dotenv/config";
import "reflect-metadata";
import assert from "node:assert/strict";
import { NestFactory } from "@nestjs/core";
import { desc, eq } from "drizzle-orm";
import { AppModule } from "./app.module.js";
import { hashVerificationToken } from "./auth/email-verification.util.js";
import { EmailService } from "./auth/email.service.js";
import { db, emailVerificationTokens, users, workspaces } from "./db/index.js";

async function main() {
  // Never hit the real Resend API during automated verification tests
  process.env.EMAIL_DISABLE_EXTERNAL_SEND = "true";

  console.log(
    "Starting NestJS app to verify Email Verification API (SHA-256 Tokens, Cooldown, Rotation, Anti-Enumeration & Single-Use)...",
  );
  const app = await NestFactory.create(AppModule, { logger: false });
  await app.listen(0, "127.0.0.1");
  const baseUrl = await app.getUrl();
  const emailService = app.get(EmailService);

  const runId = Date.now();
  const email = `verify.test.${runId}@stockpulse.local`;
  let userId: string | null = null;
  let workspaceId: string | null = null;

  try {
    // 1. Register user WITHOUT workspaceName -> unverified, 0 workspaces, nextStep: VERIFY_EMAIL
    console.log("1) Step 1: Registering user (no workspace yet) & verifying SHA-256 token storage...");
    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email,
        password: "Password123!",
        fullName: "Verify Tester",
      }),
    });
    assert.equal(regRes.status, 201);
    const regBody = (await regRes.json()) as {
      accessToken: string;
      verificationEmailSent: boolean;
      nextStep: string;
      user: { id: string; emailVerified: boolean; emailVerifiedAt: string | null };
      workspaces: Array<{ id: string }>;
    };
    userId = regBody.user.id;
    assert.equal(regBody.verificationEmailSent, true);
    assert.equal(regBody.user.emailVerified, false);
    assert.equal(regBody.user.emailVerifiedAt, null);
    assert.equal(regBody.workspaces.length, 0);
    assert.equal(regBody.nextStep, "VERIFY_EMAIL");

    // 1b. Creating a workspace BEFORE verifying email MUST fail with 403 EMAIL_NOT_VERIFIED
    const blockedWsRes = await fetch(`${baseUrl}/workspaces`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${regBody.accessToken}`,
      },
      body: JSON.stringify({
        name: "Premature Store",
        currencyCode: "NGN",
      }),
    });
    assert.equal(
      blockedWsRes.status,
      403,
      "Unverified user must NOT create a workspace before verifying email",
    );
    const blockedWsBody = (await blockedWsRes.json()) as { code?: string };
    assert.equal(blockedWsBody.code, "EMAIL_NOT_VERIFIED");

    const firstEmail = emailService.getLastDevEmail(email);
    assert.ok(firstEmail, "Expected dev outbox email to be captured");
    const firstRawToken = firstEmail.rawToken;

    const [storedToken] = await db
      .select()
      .from(emailVerificationTokens)
      .where(eq(emailVerificationTokens.userId, userId))
      .orderBy(desc(emailVerificationTokens.createdAt))
      .limit(1);
    assert.ok(storedToken);
    assert.notEqual(
      storedToken.tokenHash,
      firstRawToken,
      "Plaintext token must NEVER be stored in DB",
    );
    assert.equal(
      storedToken.tokenHash,
      hashVerificationToken(firstRawToken),
    );

    // 2. Invalid token returns 400
    console.log("2) Verifying invalid token rejection & resend cooldown...");
    const invalidRes = await fetch(`${baseUrl}/auth/verify-email`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: "invalid_token_value_1234567890" }),
    });
    assert.equal(invalidRes.status, 400);

    // 3. Immediate authenticated resend triggers 429 cooldown
    const cooldownRes = await fetch(`${baseUrl}/auth/me/resend-verification`, {
      method: "POST",
      headers: { authorization: `Bearer ${regBody.accessToken}` },
    });
    assert.equal(cooldownRes.status, 429, "Expected 429 within 60s cooldown");

    // 4. Backdate token createdAt by 2 minutes -> resend rotates token & invalidates old one
    console.log("3) Testing token rotation & old token invalidation...");
    const twoMinutesAgo = new Date(Date.now() - 120_000);
    await db
      .update(emailVerificationTokens)
      .set({ createdAt: twoMinutesAgo })
      .where(eq(emailVerificationTokens.id, storedToken.id));

    const resendRes = await fetch(`${baseUrl}/auth/me/resend-verification`, {
      method: "POST",
      headers: { authorization: `Bearer ${regBody.accessToken}` },
    });
    assert.equal(resendRes.status, 200);
    const resendBody = (await resendRes.json()) as {
      alreadyVerified: boolean;
      sent: boolean;
    };
    assert.equal(resendBody.alreadyVerified, false);
    assert.equal(resendBody.sent, true);

    const secondEmail = emailService.getLastDevEmail(email);
    assert.ok(secondEmail);
    const secondRawToken = secondEmail.rawToken;
    assert.notEqual(secondRawToken, firstRawToken);

    // Old token must now be rejected (400)
    const oldTokenRes = await fetch(`${baseUrl}/auth/verify-email`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: firstRawToken }),
    });
    assert.equal(oldTokenRes.status, 400, "Old rotated token must fail");

    // 5. Public resend endpoint returns generic 200 for unknown emails (anti-enumeration)
    console.log("4) Testing anti-enumeration on public resend endpoint...");
    const unknownResendRes = await fetch(`${baseUrl}/auth/resend-verification`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `nobody.${runId}@stockpulse.local` }),
    });
    assert.equal(unknownResendRes.status, 200);

    // 6. Test expiry guard -> temporarily expire token, verify 400, then restore
    console.log("5) Testing expired token rejection & valid verification...");
    const [latestToken] = await db
      .select()
      .from(emailVerificationTokens)
      .where(eq(emailVerificationTokens.tokenHash, hashVerificationToken(secondRawToken)))
      .limit(1);
    assert.ok(latestToken);

    const originalExpiresAt = latestToken.expiresAt;
    await db
      .update(emailVerificationTokens)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(emailVerificationTokens.id, latestToken.id));

    const expiredRes = await fetch(`${baseUrl}/auth/verify-email`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: secondRawToken }),
    });
    assert.equal(expiredRes.status, 400, "Expired token must fail");

    await db
      .update(emailVerificationTokens)
      .set({ expiresAt: originalExpiresAt })
      .where(eq(emailVerificationTokens.id, latestToken.id));

    // Verify valid token -> 200 & nextStep: CREATE_WORKSPACE
    const verifyRes = await fetch(`${baseUrl}/auth/verify-email`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: secondRawToken }),
    });
    assert.equal(verifyRes.status, 200);
    const verifyBody = (await verifyRes.json()) as {
      verified: boolean;
      email: string;
      emailVerifiedAt: string;
      nextStep: string;
    };
    assert.equal(verifyBody.verified, true);
    assert.equal(verifyBody.email, email);
    assert.ok(verifyBody.emailVerifiedAt);
    assert.equal(verifyBody.nextStep, "CREATE_WORKSPACE");

    // 7. GET /auth/me reflects verified state & nextStep: CREATE_WORKSPACE
    const meRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { authorization: `Bearer ${regBody.accessToken}` },
    });
    assert.equal(meRes.status, 200);
    const meBody = (await meRes.json()) as {
      nextStep: string;
      user: { emailVerified: boolean; emailVerifiedAt: string | null };
      workspaces: Array<{ id: string }>;
    };
    assert.equal(meBody.user.emailVerified, true);
    assert.ok(meBody.user.emailVerifiedAt);
    assert.equal(meBody.workspaces.length, 0);
    assert.equal(meBody.nextStep, "CREATE_WORKSPACE");

    // 8. Replaying already-used token fails (400)
    console.log("6) Testing single-use replay rejection & already-verified resend...");
    const replayRes = await fetch(`${baseUrl}/auth/verify-email`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: secondRawToken }),
    });
    assert.equal(replayRes.status, 400, "Single-use token replay must fail");

    // 9. Resending when already verified returns alreadyVerified: true
    const alreadyRes = await fetch(`${baseUrl}/auth/me/resend-verification`, {
      method: "POST",
      headers: { authorization: `Bearer ${regBody.accessToken}` },
    });
    assert.equal(alreadyRes.status, 200);
    const alreadyBody = (await alreadyRes.json()) as { alreadyVerified: boolean };
    assert.equal(alreadyBody.alreadyVerified, true);

    // 10. Step 3: Set up workspace now succeeds (201) & advances nextStep to DASHBOARD
    console.log("7) Step 3: Creating workspace after email verification...");
    const createWsRes = await fetch(`${baseUrl}/workspaces`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${regBody.accessToken}`,
      },
      body: JSON.stringify({
        name: "Verify Test Store",
        currencyCode: "NGN",
        industry: "Retail & ecommerce",
        country: "Nigeria",
        city: "Lagos",
      }),
    });
    assert.equal(createWsRes.status, 201);
    const createdWs = (await createWsRes.json()) as {
      id: string;
      role: string;
      timezone: string;
    };
    workspaceId = createdWs.id;
    assert.equal(createdWs.role, "ADMIN");
    assert.equal(createdWs.timezone, "Africa/Lagos");

    const finalMeRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { authorization: `Bearer ${regBody.accessToken}` },
    });
    assert.equal(finalMeRes.status, 200);
    const finalMeBody = (await finalMeRes.json()) as {
      nextStep: string;
      workspaces: Array<{ id: string }>;
    };
    assert.equal(finalMeBody.workspaces.length, 1);
    assert.equal(finalMeBody.nextStep, "DASHBOARD");

    console.log(
      "All Email Verification & Onboarding Flow checks PASSED (Register -> Verify Email -> Create Workspace -> Dashboard, SHA-256 Hashing, Cooldown, Rotation, Anti-Enumeration, Expiry & Single-Use)!",
    );
  } finally {
    if (workspaceId) {
      await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
    }
    if (userId) {
      await db.delete(users).where(eq(users.id, userId));
    }
    await app.close();
  }
}

main().catch((err) => {
  console.error("Email verification test failed:", err);
  process.exit(1);
});
