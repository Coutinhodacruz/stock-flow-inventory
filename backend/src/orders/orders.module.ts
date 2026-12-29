import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { StockLedgerModule } from "../ledger/stock-ledger.module.js";
import { WorkspacesModule } from "../workspaces/workspaces.module.js";
import { OrdersController } from "./orders.controller.js";
import { OrdersService } from "./orders.service.js";

@Module({
  imports: [AuthModule, WorkspacesModule, StockLedgerModule],
  controllers: [OrdersController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
