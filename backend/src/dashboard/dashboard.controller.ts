import { Controller, Get, Inject, UseGuards } from "@nestjs/common";
import type { WorkspaceRequestContext } from "../auth/auth.types.js";
import { JwtAuthGuard } from "../auth/jwt-auth.guard.js";
import { WorkspaceAccessGuard } from "../workspaces/workspace-access.guard.js";
import { CurrentWorkspace } from "../workspaces/workspace-context.decorator.js";
import { DashboardService } from "./dashboard.service.js";

@Controller("workspaces/:workspaceId/dashboard")
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
export class DashboardController {
  constructor(
    @Inject(DashboardService)
    private readonly dashboardService: DashboardService,
  ) {}

  @Get()
  getDashboard(@CurrentWorkspace() ctx: WorkspaceRequestContext) {
    return this.dashboardService.getWorkspaceDashboard(
      ctx.workspaceId,
      ctx.role,
    );
  }
}
