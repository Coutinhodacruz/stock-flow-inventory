import { Module } from "@nestjs/common";
import { AuthModule } from "./auth/auth.module.js";
import { CatalogModule } from "./catalog/catalog.module.js";
import { CopilotModule } from "./copilot/copilot.module.js";
import { DashboardModule } from "./dashboard/dashboard.module.js";
import { DbModule } from "./db/db.module.js";
import { DemoModule } from "./demo/demo.module.js";
import { DocsModule } from "./docs/docs.module.js";
import { HealthController } from "./health/health.controller.js";
import { HealthService } from "./health/health.service.js";
import { StockLedgerModule } from "./ledger/stock-ledger.module.js";
import { OrdersModule } from "./orders/orders.module.js";
import { UploadsModule } from "./uploads/uploads.module.js";
import { WebhooksModule } from "./webhooks/webhooks.module.js";
import { WorkspacesModule } from "./workspaces/workspaces.module.js";

@Module({
  imports: [
    DbModule,
    AuthModule,
    WorkspacesModule,
    StockLedgerModule,
    CatalogModule,
    UploadsModule,
    WebhooksModule,
    OrdersModule,
    CopilotModule,
    DashboardModule,
    DemoModule,
    DocsModule,
  ],
  controllers: [HealthController],
  providers: [HealthService],
})
export class AppModule {}
