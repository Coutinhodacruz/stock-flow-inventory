import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { CatalogModule } from "../catalog/catalog.module.js";
import { CopilotModule } from "../copilot/copilot.module.js";
import { StockLedgerModule } from "../ledger/stock-ledger.module.js";
import { OrdersModule } from "../orders/orders.module.js";
import { WorkspacesModule } from "../workspaces/workspaces.module.js";
import { RateLimitGuard } from "../common/guards/rate-limit.guard.js";
import { DemoController } from "./demo.controller.js";
import { DemoService } from "./demo.service.js";

@Module({
  imports: [
    AuthModule,
    WorkspacesModule,
    StockLedgerModule,
    CatalogModule,
    OrdersModule,
    CopilotModule,
  ],
  controllers: [DemoController],
  providers: [DemoService, RateLimitGuard],
  exports: [DemoService],
})
export class DemoModule {}
