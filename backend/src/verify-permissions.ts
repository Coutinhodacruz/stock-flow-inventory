import "dotenv/config";
import "reflect-metadata";
import assert from "node:assert/strict";
import { NestFactory } from "@nestjs/core";
import { eq } from "drizzle-orm";
import { AppModule } from "./app.module.js";
import { db, users, workspaces } from "./db/index.js";

async function main() {
  console.log(
    "Starting NestJS app to verify Fine-Grained Permission RBAC & Per-Member Overrides...",
  );
  const app = await NestFactory.create(AppModule, { logger: false });
  await app.listen(0, "127.0.0.1");
  const baseUrl = await app.getUrl();

  const runId = Date.now();
  const adminEmail = `rbac.admin.${runId}@stockpulse.local`;
  const viewerEmail = `rbac.viewer.${runId}@stockpulse.local`;
  const managerEmail = `rbac.manager.${runId}@stockpulse.local`;

  let workspaceId: string | null = null;
  let extraWorkspaceId: string | null = null;
  let adminUserId: string | null = null;
  let viewerUserId: string | null = null;
  let managerUserId: string | null = null;
  let viewerWorkspaceId: string | null = null;
  let managerWorkspaceId: string | null = null;

  try {
    // 1. Register Admin (creates Workspace A) + Viewer + Manager users
    const regAdminRes = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: adminEmail,
        password: "Password123!",
        fullName: "RBAC Admin",
        workspaceName: "RBAC Test Shop",
        currencyCode: "NGN",
      }),
    });
    assert.equal(regAdminRes.status, 201);
    const adminAuth = (await regAdminRes.json()) as {
      accessToken: string;
      user: { id: string };
      workspaces: Array<{ id: string; permissions: string[] }>;
    };
    adminUserId = adminAuth.user.id;
    workspaceId = adminAuth.workspaces[0].id;
    assert.ok(adminAuth.workspaces[0].permissions.includes("team:manage"));
    assert.ok(adminAuth.workspaces[0].permissions.includes("margins:read"));

    const regViewerRes = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: viewerEmail,
        password: "Password123!",
        fullName: "RBAC Viewer",
        workspaceName: "Viewer Scratch WS",
      }),
    });
    assert.equal(regViewerRes.status, 201);
    const viewerAuth = (await regViewerRes.json()) as {
      accessToken: string;
      user: { id: string };
      workspaces: Array<{ id: string }>;
    };
    viewerUserId = viewerAuth.user.id;
    viewerWorkspaceId = viewerAuth.workspaces[0].id;

    const regManagerRes = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: managerEmail,
        password: "Password123!",
        fullName: "RBAC Manager",
        workspaceName: "Manager Scratch WS",
      }),
    });
    assert.equal(regManagerRes.status, 201);
    const managerAuth = (await regManagerRes.json()) as {
      accessToken: string;
      user: { id: string };
      workspaces: Array<{ id: string }>;
    };
    managerUserId = managerAuth.user.id;
    managerWorkspaceId = managerAuth.workspaces[0].id;

    // 2. Check /workspaces/permissions/catalog route (must NOT collide with :workspaceId)
    console.log("1) Checking GET /workspaces/permissions/catalog...");
    const catalogRes = await fetch(`${baseUrl}/workspaces/permissions/catalog`, {
      headers: { authorization: `Bearer ${adminAuth.accessToken}` },
    });
    assert.equal(catalogRes.status, 200);
    const catalog = (await catalogRes.json()) as {
      permissions: Array<{ key: string }>;
      roleDefaults: Record<string, string[]>;
    };
    assert.equal(catalog.permissions.length, 22);
    assert.equal(catalog.roleDefaults.ADMIN.length, 22);
    assert.equal(catalog.roleDefaults.MANAGER.length, 16);
    assert.equal(catalog.roleDefaults.VIEWER.length, 7);

    // 3. Seed one supplier and one product/variant as Admin
    const supplierRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/suppliers`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${adminAuth.accessToken}`,
        },
        body: JSON.stringify({ name: "Test Supplier Ltd" }),
      },
    );
    assert.equal(supplierRes.status, 201);
    const supplier = (await supplierRes.json()) as { id: string };

    const productRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/products`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${adminAuth.accessToken}`,
        },
        body: JSON.stringify({
          name: "RBAC Test Item",
          variants: [
            {
              sku: `RBAC-SKU-${runId}`,
              costPriceMinor: 50000,
              sellingPriceMinor: 100000,
              initialStock: 10,
            },
          ],
        }),
      },
    );
    assert.equal(productRes.status, 201);
    const product = (await productRes.json()) as {
      variants: Array<{ id: string }>;
    };
    const variantId = product.variants[0].id;

    // 4. Invite Viewer and Manager into Admin's workspace
    const inviteViewerRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/members`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${adminAuth.accessToken}`,
        },
        body: JSON.stringify({ email: viewerEmail, role: "VIEWER" }),
      },
    );
    assert.equal(inviteViewerRes.status, 201);
    const viewerMember = (await inviteViewerRes.json()) as { memberId: string };

    const inviteManagerRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/members`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${adminAuth.accessToken}`,
        },
        body: JSON.stringify({ email: managerEmail, role: "MANAGER" }),
      },
    );
    assert.equal(inviteManagerRes.status, 201);
    const managerMember = (await inviteManagerRes.json()) as {
      memberId: string;
    };

    // 5. Verify default VIEWER boundaries
    console.log("2) Verifying default VIEWER permission boundaries...");
    const viewerTeamRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/members`,
      { headers: { authorization: `Bearer ${viewerAuth.accessToken}` } },
    );
    assert.equal(viewerTeamRes.status, 403, "VIEWER lacks team:read");

    const viewerSoBlockedRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/sales-orders`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${viewerAuth.accessToken}`,
        },
        body: JSON.stringify({
          partyName: "Blocked Customer",
          items: [{ variantId, quantity: 1 }],
        }),
      },
    );
    assert.equal(
      viewerSoBlockedRes.status,
      403,
      "VIEWER lacks sales_orders:write",
    );

    const viewerPoBlockedRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/purchase-orders`,
      { headers: { authorization: `Bearer ${viewerAuth.accessToken}` } },
    );
    assert.equal(
      viewerPoBlockedRes.status,
      403,
      "VIEWER lacks purchase_orders:read",
    );

    // 6. Grant custom `sales_orders:write` override to VIEWER
    console.log(
      "3) Granting custom sales_orders:write override to VIEWER & verifying isolation...",
    );
    const grantRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/members/${viewerMember.memberId}/permissions`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${adminAuth.accessToken}`,
        },
        body: JSON.stringify({ grant: ["sales_orders:write"] }),
      },
    );
    assert.equal(grantRes.status, 200);
    const grantBody = (await grantRes.json()) as { permissions: string[] };
    assert.ok(grantBody.permissions.includes("sales_orders:write"));

    // Reject overlapping grant + revoke with 400
    const overlapRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/members/${viewerMember.memberId}/permissions`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${adminAuth.accessToken}`,
        },
        body: JSON.stringify({
          grant: ["sales_orders:write"],
          revoke: ["sales_orders:write"],
        }),
      },
    );
    assert.equal(overlapRes.status, 400);

    // VIEWER can now create a Sales Order (201)
    const viewerSoAllowedRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/sales-orders`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${viewerAuth.accessToken}`,
        },
        body: JSON.stringify({
          partyName: "Allowed Override Customer",
          channel: "WHATSAPP",
          items: [{ variantId, quantity: 1 }],
        }),
      },
    );
    assert.equal(
      viewerSoAllowedRes.status,
      201,
      "VIEWER with sales_orders:write override must be allowed to create SO",
    );

    // VIEWER is still blocked from products:write, purchase_orders:read, and margins:read
    const viewerProductBlockedRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/products`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${viewerAuth.accessToken}`,
        },
        body: JSON.stringify({ name: "Should Fail" }),
      },
    );
    assert.equal(viewerProductBlockedRes.status, 403);

    const viewerPoStillBlocked = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/purchase-orders`,
      { headers: { authorization: `Bearer ${viewerAuth.accessToken}` } },
    );
    assert.equal(viewerPoStillBlocked.status, 403);

    const viewerProductsListRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/products`,
      { headers: { authorization: `Bearer ${viewerAuth.accessToken}` } },
    );
    assert.equal(viewerProductsListRes.status, 200);
    const viewerProductsList = (await viewerProductsListRes.json()) as {
      items: Array<{ variants: Array<{ costPriceMinor: number | null }> }>;
    };
    assert.equal(
      viewerProductsList.items[0].variants[0].costPriceMinor,
      null,
      "VIEWER still lacks margins:read so costPriceMinor must be null",
    );

    // 7. Revoke `purchase_orders:write` from MANAGER (keeps `purchase_orders:read`)
    console.log(
      "4) Revoking purchase_orders:write from MANAGER & testing lockout guard...",
    );
    const revokeRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/members/${managerMember.memberId}/permissions`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${adminAuth.accessToken}`,
        },
        body: JSON.stringify({ revoke: ["purchase_orders:write"] }),
      },
    );
    assert.equal(revokeRes.status, 200);

    const managerPoListRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/purchase-orders`,
      { headers: { authorization: `Bearer ${managerAuth.accessToken}` } },
    );
    assert.equal(
      managerPoListRes.status,
      200,
      "MANAGER retains purchase_orders:read",
    );

    const managerPoCreateRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/purchase-orders`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${managerAuth.accessToken}`,
        },
        body: JSON.stringify({
          supplierId: supplier.id,
          items: [{ variantId, quantity: 2 }],
        }),
      },
    );
    assert.equal(
      managerPoCreateRes.status,
      403,
      "MANAGER with revoked purchase_orders:write must get 403",
    );

    // 8. Lockout guard: sole ADMIN cannot revoke `team:manage` from themselves
    const membersListRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/members`,
      { headers: { authorization: `Bearer ${adminAuth.accessToken}` } },
    );
    const members = (await membersListRes.json()) as Array<{
      memberId: string;
      userId: string;
    }>;
    const adminMembership = members.find((m) => m.userId === adminUserId);
    assert.ok(adminMembership);

    const lockoutRes = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/members/${adminMembership.memberId}/permissions`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${adminAuth.accessToken}`,
        },
        body: JSON.stringify({ revoke: ["team:manage"] }),
      },
    );
    assert.equal(
      lockoutRes.status,
      400,
      "Must block revoking team:manage from last member holding it",
    );

    // 9. Workspace creation requires verified email, then supports profile fields & PATCH /workspaces/:workspaceId (settings:manage)
    console.log(
      "5) Verifying verified-email gate, workspace profile fields (industry, country, city) & settings:manage guard...",
    );
    const unverifiedWsRes = await fetch(`${baseUrl}/workspaces`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${adminAuth.accessToken}`,
      },
      body: JSON.stringify({ name: "Blocked Until Verified", currencyCode: "NGN" }),
    });
    assert.equal(
      unverifiedWsRes.status,
      403,
      "Unverified user must get 403 when calling POST /workspaces",
    );

    await db
      .update(users)
      .set({ emailVerifiedAt: new Date() })
      .where(eq(users.id, adminUserId));

    const createWsRes = await fetch(`${baseUrl}/workspaces`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${adminAuth.accessToken}`,
      },
      body: JSON.stringify({
        name: "Abuja Branch Store",
        currencyCode: "NGN",
        industry: "Retail & ecommerce",
        country: "Nigeria",
        city: "Abuja",
      }),
    });
    assert.equal(createWsRes.status, 201);
    const createdWs = (await createWsRes.json()) as {
      id: string;
      industry: string | null;
      country: string | null;
      city: string | null;
      timezone: string;
      webhookSecret?: unknown;
    };
    extraWorkspaceId = createdWs.id;
    assert.equal(createdWs.industry, "Retail & ecommerce");
    assert.equal(createdWs.country, "Nigeria");
    assert.equal(createdWs.city, "Abuja");
    assert.equal(
      createdWs.timezone,
      "Africa/Lagos",
      "Expected Nigeria/Abuja to auto-derive Africa/Lagos timezone",
    );
    assert.equal(
      "webhookSecret" in createdWs,
      false,
      "webhookSecret must never be leaked in workspace responses",
    );

    // Changing country/city to US/Los Angeles auto-updates timezone to America/Los_Angeles
    const patchUsRes = await fetch(`${baseUrl}/workspaces/${workspaceId}`, {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${adminAuth.accessToken}`,
      },
      body: JSON.stringify({
        country: "United States",
        city: "Los Angeles",
      }),
    });
    assert.equal(patchUsRes.status, 200);
    const patchedUs = (await patchUsRes.json()) as { timezone: string };
    assert.equal(patchedUs.timezone, "America/Los_Angeles");

    const patchAdminRes = await fetch(`${baseUrl}/workspaces/${workspaceId}`, {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${adminAuth.accessToken}`,
      },
      body: JSON.stringify({
        industry: "Fashion & apparel",
        country: "Nigeria",
        city: "Lagos",
        address: "10 Admiralty Way, Lekki",
        phone: "+2348012345678",
        taxId: "RC-998877",
      }),
    });
    assert.equal(patchAdminRes.status, 200);
    const patchedWs = (await patchAdminRes.json()) as {
      industry: string | null;
      country: string | null;
      city: string | null;
      timezone: string;
      address: string | null;
      phone: string | null;
      taxId: string | null;
      webhookSecret?: unknown;
    };
    assert.equal(patchedWs.industry, "Fashion & apparel");
    assert.equal(patchedWs.country, "Nigeria");
    assert.equal(patchedWs.city, "Lagos");
    assert.equal(patchedWs.timezone, "Africa/Lagos");
    assert.equal(patchedWs.address, "10 Admiralty Way, Lekki");
    assert.equal(patchedWs.phone, "+2348012345678");
    assert.equal(patchedWs.taxId, "RC-998877");
    assert.equal("webhookSecret" in patchedWs, false);

    // MANAGER and VIEWER lack settings:manage -> 403
    const patchManagerRes = await fetch(`${baseUrl}/workspaces/${workspaceId}`, {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${managerAuth.accessToken}`,
      },
      body: JSON.stringify({ city: "Kano" }),
    });
    assert.equal(patchManagerRes.status, 403);

    const patchViewerRes = await fetch(`${baseUrl}/workspaces/${workspaceId}`, {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${viewerAuth.accessToken}`,
      },
      body: JSON.stringify({ city: "Ibadan" }),
    });
    assert.equal(patchViewerRes.status, 403);

    console.log(
      "All Permission RBAC checks PASSED (Catalog, Default Boundaries, Custom Grant/Revoke Overrides, Margin Isolation, team:manage Lockout Guard & Workspace Settings RBAC)!",
    );
  } finally {
    if (extraWorkspaceId) {
      await db.delete(workspaces).where(eq(workspaces.id, extraWorkspaceId));
    }
    if (workspaceId) {
      await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
    }
    if (viewerWorkspaceId) {
      await db.delete(workspaces).where(eq(workspaces.id, viewerWorkspaceId));
    }
    if (managerWorkspaceId) {
      await db.delete(workspaces).where(eq(workspaces.id, managerWorkspaceId));
    }
    if (adminUserId) {
      await db.delete(users).where(eq(users.id, adminUserId));
    }
    if (viewerUserId) {
      await db.delete(users).where(eq(users.id, viewerUserId));
    }
    if (managerUserId) {
      await db.delete(users).where(eq(users.id, managerUserId));
    }
    await app.close();
  }
}

main().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
