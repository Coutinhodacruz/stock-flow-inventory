import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { WorkspacesModule } from "../workspaces/workspaces.module.js";
import { StockLedgerController } from "./stock-ledger.controller.js";
import { StockLedgerService } from "./stock-ledger.service.js";

@Module({
  imports: [AuthModule, WorkspacesModule],
  controllers: [StockLedgerController],
  providers: [StockLedgerService],
  exports: [StockLedgerService],
})
export class StockLedgerModule {}
