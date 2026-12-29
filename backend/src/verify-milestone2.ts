import "dotenv/config";
import "reflect-metadata";
import assert from "node:assert/strict";
import { NestFactory } from "@nestjs/core";
import { eq } from "drizzle-orm";
import { AppModule } from "./app.module.js";
import { signAccessToken, verifyAccessToken } from "./auth/jwt.util.js";
import { hashPassword, verifyPassword } from "./auth/password.util.js";
import { formatMinorMoney, fromMinorUnits, toMinorUnits } from "./common/money.js";
import { db, users, workspaces } from "./db/index.js";

async function main() {
  console.log("1) Verifying scrypt password hashing & JWT HS256 signing...");
  const hash = await hashPassword("SuperSecret123!");
  assert.equal(await verifyPassword("SuperSecret123!", hash), true);
  assert.equal(await verifyPassword("WrongPassword!", hash), false);

  const token = signAccessToken({
    sub: "00000000-0000-0000-0000-000000000001",
    email: "test@example.com",
  });
  const verified = verifyAccessToken(token);
  assert.equal(verified?.email, "test@example.com");
  assert.equal(verifyAccessToken(`${token}tampered`), null);

  console.log("2) Verifying minor-unit money math (kobo / cents)...");
  assert.equal(toMinorUnits(1500.5), 150050);
  assert.equal(fromMinorUnits(150050), 1500.5);
  assert.ok(formatMinorMoney(150000, "NGN").includes("1,500.00"));
  assert.equal(formatMinorMoney(2900, "USD"), "$29.00");

  console.log("3) Starting NestJS app to test Auth, Multi-Tenancy & RBAC...");
  const app = await NestFactory.create(AppModule, { logger: false });
  await app.listen(0, "127.0.0.1");
  const baseUrl = await app.getUrl();

  const runId = Date.now();
  const emailA = `esther.test.${runId}@stockflow.local`;
  const emailB = `dominic.test.${runId}@stockflow.local`;

  let userAId: string | null = null;
  let userBId: string | null = null;
  let workspaceAId: string | null = null;
  let workspaceBId: string | null = null;

  try {
    // User A registers Workspace A
    const regARes = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: emailA,
        password: "Password123!",
        fullName: "Esther Founder",
        workspaceName: "Lagos Boutique",
        currencyCode: "ngn",
      }),
    });
    assert.equal(regARes.status, 201);
    const regA = (await regARes.json()) as {
      accessToken: string;
      user: { id: string };
      workspaces: Array<{ id: string; role: string; currencyCode: string }>;
    };
    userAId = regA.user.id;
    workspaceAId = regA.workspaces[0].id;
    assert.equal(regA.workspaces[0].role, "ADMIN");
    assert.equal(regA.workspaces[0].currencyCode, "NGN");

    // User B registers Workspace B
    const regBRes = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: emailB,
        password: "Password123!",
        fullName: "Dominic Partner",
        workspaceName: "Abuja Electronics",
        currencyCode: "USD",
      }),
    });
    assert.equal(regBRes.status, 201);
    const regB = (await regBRes.json()) as {
      accessToken: string;
      user: { id: string };
      workspaces: Array<{ id: string }>;
    };
    userBId = regB.user.id;
    workspaceBId = regB.workspaces[0].id;

    // Cross-tenant isolation: User B MUST NOT read Workspace A
    const crossTenantRes = await fetch(
      `${baseUrl}/workspaces/${workspaceAId}`,
      {
        headers: { authorization: `Bearer ${regB.accessToken}` },
      },
    );
    assert.equal(
      crossTenantRes.status,
      403,
      "Expected 403 Forbidden on cross-tenant access",
    );

    // User A invites User B as VIEWER to Workspace A
    const inviteRes = await fetch(
      `${baseUrl}/workspaces/${workspaceAId}/members`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${regA.accessToken}`,
        },
        body: JSON.stringify({
          email: emailB,
          role: "VIEWER",
        }),
      },
    );
    assert.equal(inviteRes.status, 201);

    // User B can now read Workspace A as VIEWER
    const viewerReadRes = await fetch(`${baseUrl}/workspaces/${workspaceAId}`, {
      headers: { authorization: `Bearer ${regB.accessToken}` },
    });
    assert.equal(viewerReadRes.status, 200);

    // RBAC check: User B (VIEWER) MUST NOT invite new members (ADMIN-only)
    const viewerInviteRes = await fetch(
      `${baseUrl}/workspaces/${workspaceAId}/members`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${regB.accessToken}`,
        },
        body: JSON.stringify({
          email: `extra.${runId}@stockflow.local`,
          role: "VIEWER",
        }),
      },
    );
    assert.equal(
      viewerInviteRes.status,
      403,
      "Expected 403 Forbidden when VIEWER calls ADMIN endpoint",
    );

    // Last-admin lockout protection: User A cannot demote themselves while sole ADMIN
    const membersRes = await fetch(
      `${baseUrl}/workspaces/${workspaceAId}/members`,
      {
        headers: { authorization: `Bearer ${regA.accessToken}` },
      },
    );
    const members = (await membersRes.json()) as Array<{
      memberId: string;
      userId: string;
    }>;
    const adminMembership = members.find((m) => m.userId === userAId);
    assert.ok(adminMembership);

    const demoteRes = await fetch(
      `${baseUrl}/workspaces/${workspaceAId}/members/${adminMembership.memberId}`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${regA.accessToken}`,
        },
        body: JSON.stringify({ role: "MANAGER" }),
      },
    );
    assert.equal(
      demoteRes.status,
      400,
      "Expected 400 Bad Request when demoting sole ADMIN",
    );

    console.log(
      "All Milestone 2 checks PASSED (JWT Auth, Cross-Tenant Isolation, RBAC, Last-Admin Protection)!",
    );
  } finally {
    // Clean up test records before closing NestJS (which shuts down the pg Pool)
    if (workspaceAId) {
      await db.delete(workspaces).where(eq(workspaces.id, workspaceAId));
    }
    if (workspaceBId) {
      await db.delete(workspaces).where(eq(workspaces.id, workspaceBId));
    }
    if (userAId) {
      await db.delete(users).where(eq(users.id, userAId));
    }
    if (userBId) {
      await db.delete(users).where(eq(users.id, userBId));
    }
    await app.close();
  }
}

main().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
