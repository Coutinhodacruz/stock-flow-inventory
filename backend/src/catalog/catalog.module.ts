import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { StockLedgerModule } from "../ledger/stock-ledger.module.js";
import { WorkspacesModule } from "../workspaces/workspaces.module.js";
import { CatalogController } from "./catalog.controller.js";
import { CatalogService } from "./catalog.service.js";

@Module({
  imports: [AuthModule, WorkspacesModule, StockLedgerModule],
  controllers: [CatalogController],
  providers: [CatalogService],
  exports: [CatalogService],
})
export class CatalogModule {}
