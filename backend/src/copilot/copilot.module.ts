import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { WorkspacesModule } from "../workspaces/workspaces.module.js";
import { RateLimitGuard } from "../common/guards/rate-limit.guard.js";
import { CopilotController } from "./copilot.controller.js";
import { CopilotService } from "./copilot.service.js";
import { InventoryToolsService } from "./inventory-tools.service.js";

@Module({
  imports: [AuthModule, WorkspacesModule],
  controllers: [CopilotController],
  providers: [InventoryToolsService, CopilotService, RateLimitGuard],
  exports: [CopilotService, InventoryToolsService],
})
export class CopilotModule {}
