import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { StockLedgerModule } from "../ledger/stock-ledger.module.js";
import { WorkspacesModule } from "../workspaces/workspaces.module.js";
import { WebhooksController } from "./webhooks.controller.js";
import { WebhooksService } from "./webhooks.service.js";

@Module({
  imports: [AuthModule, WorkspacesModule, StockLedgerModule],
  controllers: [WebhooksController],
  providers: [WebhooksService],
  exports: [WebhooksService],
})
export class WebhooksModule {}
