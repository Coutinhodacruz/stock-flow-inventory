import { Inject, Injectable } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import { AuthService } from "../auth/auth.service.js";
import type { WorkspaceRole } from "../auth/auth.types.js";
import { signAccessToken } from "../auth/jwt.util.js";
import { hashPassword } from "../auth/password.util.js";
import { CatalogService } from "../catalog/catalog.service.js";
import { CopilotService } from "../copilot/copilot.service.js";
import { DRIZZLE_DB } from "../db/db.module.js";
import {
  users,
  workspaceMembers,
  workspaces,
  type Database,
} from "../db/index.js";
import { StockLedgerService } from "../ledger/stock-ledger.service.js";
import { OrdersService } from "../orders/orders.service.js";

export const DEMO_WORKSPACE_SLUG = "lagos-megamart-demo";

const DEMO_USERS: Record<
  WorkspaceRole,
  { email: string; fullName: string }
> = {
  ADMIN: {
    email: "demo.admin@stockpulse.app",
    fullName: "Esther Founder (Demo Admin)",
  },
  MANAGER: {
    email: "demo.manager@stockpulse.app",
    fullName: "Tunde Operations (Demo Manager)",
  },
  VIEWER: {
    email: "demo.viewer@stockpulse.app",
    fullName: "Amaka Sales Desk (Demo Viewer)",
  },
};

@Injectable()
export class DemoService {
  private seedingPromise: Promise<string> | null = null;

  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database,
    @Inject(AuthService) private readonly authService: AuthService,
    @Inject(CatalogService) private readonly catalogService: CatalogService,
    @Inject(StockLedgerService)
    private readonly stockLedgerService: StockLedgerService,
    @Inject(OrdersService) private readonly ordersService: OrdersService,
    @Inject(CopilotService) private readonly copilotService: CopilotService,
  ) {}

  /**
   * Idempotently seeds the flagship "Lagos MegaMart & Tech Hub" demo workspace
   * (team roles, suppliers, multi-variant SKUs, audited ledger movements, orders,
   * and `pgvector` supplier price lists) so recruiters and SME buyers can explore
   * every feature in one click without registering.
   */
  async ensureDemoWorkspaceSeeded(): Promise<string> {
    if (this.seedingPromise) {
      return this.seedingPromise;
    }

    this.seedingPromise = this.seedIfMissing().finally(() => {
      this.seedingPromise = null;
    });

    return this.seedingPromise;
  }

  private async ensureDemoPersonaMemberships(workspaceId: string): Promise<void> {
    const sharedDemoHash = await hashPassword("StockPulseDemo2027!");
    const roleEntries = Object.entries(DEMO_USERS) as Array<
      [WorkspaceRole, { email: string; fullName: string }]
    >;

    for (const [role, profile] of roleEntries) {
      let [u] = await this.db
        .select()
        .from(users)
        .where(eq(users.email, profile.email))
        .limit(1);

      if (!u) {
        [u] = await this.db
          .insert(users)
          .values({
            email: profile.email,
            fullName: profile.fullName,
            passwordHash: sharedDemoHash,
            emailVerifiedAt: new Date(),
          })
          .returning();
      }

      const [membership] = await this.db
        .select({ id: workspaceMembers.id })
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, workspaceId),
            eq(workspaceMembers.userId, u.id),
          ),
        )
        .limit(1);

      if (!membership) {
        await this.db.insert(workspaceMembers).values({
          workspaceId,
          userId: u.id,
          role,
        });
      }
    }
  }

  private async seedIfMissing(): Promise<string> {
    const [existingWs] = await this.db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.slug, DEMO_WORKSPACE_SLUG))
      .limit(1);

    if (existingWs) {
      // Idempotently ensure @stockpulse.app personas exist even on DBs seeded before the rebrand
      await this.ensureDemoPersonaMemberships(existingWs.id);
      return existingWs.id;
    }

    const sharedDemoHash = await hashPassword("StockPulseDemo2027!");

    // 1. Create the 3 role personas + PRO Demo Workspace inside a transaction
    const { workspaceId, adminUserId } = await this.db.transaction(
      async (tx) => {
        const [ws] = await tx
          .insert(workspaces)
          .values({
            name: "Lagos MegaMart & Tech Hub (StockPulse Demo)",
            slug: DEMO_WORKSPACE_SLUG,
            currencyCode: "NGN",
            subscriptionTier: "PRO",
            industry: "Retail & ecommerce",
            country: "Nigeria",
            city: "Lagos",
            timezone: "Africa/Lagos",
            businessEmail: "orders@lagosmegamart.ng",
            phone: "+2348095550101",
            address: "24 Allen Avenue, Ikeja, Lagos",
            taxId: "RC-1849201",
          })
          .returning();

        const roleEntries = Object.entries(DEMO_USERS) as Array<
          [WorkspaceRole, { email: string; fullName: string }]
        >;

        let resolvedAdminId = "";

        for (const [role, profile] of roleEntries) {
          let [u] = await tx
            .select()
            .from(users)
            .where(eq(users.email, profile.email))
            .limit(1);

          if (!u) {
            [u] = await tx
              .insert(users)
              .values({
                email: profile.email,
                fullName: profile.fullName,
                passwordHash: sharedDemoHash,
                emailVerifiedAt: new Date(),
              })
              .returning();
          }

          await tx.insert(workspaceMembers).values({
            workspaceId: ws.id,
            userId: u.id,
            role,
          });

          if (role === "ADMIN") {
            resolvedAdminId = u.id;
          }
        }

        return { workspaceId: ws.id, adminUserId: resolvedAdminId };
      },
    );

    // 2. Seed realistic Nigerian B2B suppliers
    const cvSupplier = await this.catalogService.createSupplier(workspaceId, {
      name: "Computer Village Wholesale Ltd",
      contactEmail: "b2b@computervillagewholesale.ng",
      phone: "+2348031112233",
      address: "14 Otigba Street, Ikeja, Lagos",
    });

    const balogunSupplier = await this.catalogService.createSupplier(
      workspaceId,
      {
        name: "Balogun Fashion & Textiles Supply",
        contactEmail: "orders@baloguntextiles.ng",
        phone: "+2348024445566",
        address: "32 Martins Street, Lagos Island",
      },
    );

    // 3. Seed realistic multi-variant catalog with audited opening stock
    const chargerProduct = await this.catalogService.createProduct(
      workspaceId,
      adminUserId,
      "ADMIN",
      {
        name: "65W GaN Fast USB-C Charger",
        category: "Electronics",
        description: "Dual-port laptop and smartphone fast wall charger",
        variants: [
          {
            sku: "USBC-65W-BLK",
            attributes: { color: "Matte Black", plug: "UK 3-Pin" },
            costPriceMinor: 1080000, // ₦10,800
            sellingPriceMinor: 1850000, // ₦18,500
            lowStockThreshold: 6,
            initialStock: 18,
          },
          {
            sku: "USBC-65W-WHT",
            attributes: { color: "Glacier White", plug: "UK 3-Pin" },
            costPriceMinor: 1080000,
            sellingPriceMinor: 1850000,
            lowStockThreshold: 6,
            initialStock: 24,
          },
        ],
      },
    );

    const powerbankProduct = await this.catalogService.createProduct(
      workspaceId,
      adminUserId,
      "ADMIN",
      {
        name: "20,000mAh PD Slim Power Bank",
        category: "Electronics",
        description: "22.5W fast-charge power bank with LED battery readout",
        variants: [
          {
            sku: "PB-20K-SLATE",
            attributes: { color: "Slate Grey", capacity: "20000mAh" },
            costPriceMinor: 1450000,
            sellingPriceMinor: 2400000,
            lowStockThreshold: 5,
            initialStock: 15,
          },
        ],
      },
    );

    const ankaraProduct = await this.catalogService.createProduct(
      workspaceId,
      adminUserId,
      "ADMIN",
      {
        name: "Adire Silk Wrap Dress",
        category: "Fashion",
        description: "Hand-dyed indigo wrap dress for boutique social commerce",
        variants: [
          {
            sku: "ADIRE-DRESS-M",
            attributes: { size: "M", pattern: "Indigo Gold" },
            costPriceMinor: 950000,
            sellingPriceMinor: 1750000,
            lowStockThreshold: 4,
            initialStock: 10,
          },
          {
            sku: "ADIRE-DRESS-L",
            attributes: { size: "L", pattern: "Indigo Gold" },
            costPriceMinor: 950000,
            sellingPriceMinor: 1750000,
            lowStockThreshold: 4,
            initialStock: 12,
          },
        ],
      },
    );

    const blkChargerId = chargerProduct.variants.find(
      (v) => v.sku === "USBC-65W-BLK",
    )!.id;
    const whtChargerId = chargerProduct.variants.find(
      (v) => v.sku === "USBC-65W-WHT",
    )!.id;
    const powerbankId = powerbankProduct.variants[0].id;
    const dressMId = ankaraProduct.variants.find(
      (v) => v.sku === "ADIRE-DRESS-M",
    )!.id;

    // 4. Seed realistic Purchase Order (FULFILLED restock) & Sales Orders (FULFILLED + CONFIRMED)
    const po = await this.ordersService.createPurchaseOrder(
      workspaceId,
      adminUserId,
      {
        supplierId: cvSupplier.id,
        notes: "Q1 Computer Village charger restock",
        items: [{ variantId: whtChargerId, quantity: 10 }],
      },
    );
    await this.ordersService.transitionPurchaseOrderStatus(
      workspaceId,
      po.id,
      adminUserId,
      { status: "CONFIRMED" },
    );
    await this.ordersService.transitionPurchaseOrderStatus(
      workspaceId,
      po.id,
      adminUserId,
      { status: "FULFILLED", note: "Checked in at Ikeja storeroom" },
    );

    // Fulfilled Sales Order that drops USBC-65W-BLK from 18 -> 4 (triggering low-stock & 14-day stockout forecast!)
    const soFulfilled = await this.ordersService.createSalesOrder(
      workspaceId,
      adminUserId,
      {
        partyName: "Yaba Co-Working & Gadgets Shop",
        partyEmail: "procurement@yabagadgets.ng",
        channel: "WHATSAPP",
        notes: "Express dispatch rider delivery",
        items: [
          { variantId: blkChargerId, quantity: 14 },
          { variantId: powerbankId, quantity: 6 },
        ],
      },
    );
    await this.ordersService.transitionSalesOrderStatus(
      workspaceId,
      soFulfilled.id,
      adminUserId,
      { status: "CONFIRMED" },
    );
    await this.ordersService.transitionSalesOrderStatus(
      workspaceId,
      soFulfilled.id,
      adminUserId,
      { status: "FULFILLED" },
    );

    // Confirmed Instagram boutique Sales Order (drops ADIRE-DRESS-M from 10 -> 3, also low stock!)
    const soConfirmed = await this.ordersService.createSalesOrder(
      workspaceId,
      adminUserId,
      {
        partyName: "Zainab Boutique Pop-Up (Lekki Phase 1)",
        partyEmail: "zainab@lekkiboutique.ng",
        channel: "INSTAGRAM",
        notes: "Instagram DM order — awaiting Friday courier pickup",
        items: [{ variantId: dressMId, quantity: 7 }],
      },
    );
    await this.ordersService.transitionSalesOrderStatus(
      workspaceId,
      soConfirmed.id,
      adminUserId,
      { status: "CONFIRMED" },
    );

    // One manual stock shrinkage adjustment for audit realism
    await this.stockLedgerService.recordMovement({
      workspaceId,
      variantId: powerbankId,
      movementType: "ADJUSTMENT",
      quantityDelta: -1,
      referenceType: "MANUAL",
      note: "End-of-week physical count: 1 dented retail box moved to display sample",
      createdBy: adminUserId,
    });

    // 5. Seed 2 supplier price list documents into `pgvector` for instant AI Co-Pilot Q&A!
    await this.copilotService.ingestDocument(workspaceId, adminUserId, {
      fileName: "computer-village-q1-2027-pricelist.pdf",
      supplierName: cvSupplier.name,
      effectiveDate: "2027-01-15",
      contentText: [
        "Computer Village Wholesale Ltd — Official Q1 2027 B2B Price List (Ikeja, Lagos).",
        "SKU USBC-65W-BLK & USBC-65W-WHT (65W GaN Fast USB-C Charger): Unit cost NGN 10,800.00 (MOQ 20 units) or NGN 10,200.00 for orders of 50+ units. Delivery lead time: 24 hours within Lagos.",
        "SKU PB-20K-SLATE (20,000mAh PD Slim Power Bank): Unit cost NGN 14,500.00 (MOQ 15 units). Warranty: 12 months manufacturer replacement.",
      ].join("\n\n"),
    });

    await this.copilotService.ingestDocument(workspaceId, adminUserId, {
      fileName: "balogun-fashion-q1-2027-catalog.pdf",
      supplierName: balogunSupplier.name,
      effectiveDate: "2027-02-01",
      contentText: [
        "Balogun Fashion & Textiles Supply — Q1 2027 Wholesale Boutique Sheet.",
        "SKU ADIRE-DRESS-M & ADIRE-DRESS-L (Adire Silk Wrap Dress, Indigo Gold): Wholesale cost NGN 9,500.00 per piece (MOQ 10 pieces assorted sizes). Custom dye batch restock takes 4 business days.",
      ].join("\n\n"),
    });

    return workspaceId;
  }

  async loginAsDemoRole(role: WorkspaceRole = "ADMIN") {
    const workspaceId = await this.ensureDemoWorkspaceSeeded();
    const persona = DEMO_USERS[role];

    const [user] = await this.db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        avatarUrl: users.avatarUrl,
        emailVerifiedAt: users.emailVerifiedAt,
      })
      .from(users)
      .where(eq(users.email, persona.email))
      .limit(1);

    const userWorkspaces = await this.authService.listUserWorkspaces(user.id);
    const accessToken = signAccessToken({
      sub: user.id,
      email: user.email,
    });

    return {
      isDemo: true,
      activeDemoRole: role,
      demoWorkspaceId: workspaceId,
      accessToken,
      user: {
        ...user,
        emailVerified: Boolean(user.emailVerifiedAt),
      },
      workspaces: userWorkspaces,
    };
  }
}
