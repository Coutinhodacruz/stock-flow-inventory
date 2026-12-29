import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { CopilotModule } from "../copilot/copilot.module.js";
import { WorkspacesModule } from "../workspaces/workspaces.module.js";
import { DashboardController } from "./dashboard.controller.js";
import { DashboardService } from "./dashboard.service.js";

@Module({
  imports: [AuthModule, WorkspacesModule, CopilotModule],
  controllers: [DashboardController],
  providers: [DashboardService],
  exports: [DashboardService],
})
export class DashboardModule {}
