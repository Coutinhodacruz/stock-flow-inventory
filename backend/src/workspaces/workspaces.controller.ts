import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  UseGuards,
} from "@nestjs/common";
import type {
  AuthenticatedUser,
  WorkspaceRequestContext,
} from "../auth/auth.types.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import { JwtAuthGuard } from "../auth/jwt-auth.guard.js";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe.js";
import { Roles } from "./roles.decorator.js";
import { WorkspaceAccessGuard } from "./workspace-access.guard.js";
import { CurrentWorkspace } from "./workspace-context.decorator.js";
import {
  createWorkspaceSchema,
  inviteMemberSchema,
  updateMemberRoleSchema,
  type CreateWorkspaceInput,
  type InviteMemberInput,
  type UpdateMemberRoleInput,
} from "./workspaces.dto.js";
import { WorkspacesService } from "./workspaces.service.js";

@Controller("workspaces")
@UseGuards(JwtAuthGuard)
export class WorkspacesController {
  constructor(
    @Inject(WorkspacesService)
    private readonly workspacesService: WorkspacesService,
  ) {}

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createWorkspaceSchema))
    body: CreateWorkspaceInput,
  ) {
    return this.workspacesService.createWorkspace(user.id, body);
  }

  @Get()
  listMine(@CurrentUser() user: AuthenticatedUser) {
    return this.workspacesService.listForUser(user.id);
  }

  @Get(":workspaceId")
  @UseGuards(WorkspaceAccessGuard)
  getOne(@CurrentWorkspace() ctx: WorkspaceRequestContext) {
    return {
      ...ctx.workspace,
      myRole: ctx.role,
    };
  }

  @Get(":workspaceId/members")
  @UseGuards(WorkspaceAccessGuard)
  listMembers(@CurrentWorkspace() ctx: WorkspaceRequestContext) {
    return this.workspacesService.listMembers(ctx.workspaceId);
  }

  @Post(":workspaceId/members")
  @UseGuards(WorkspaceAccessGuard)
  @Roles("ADMIN")
  inviteMember(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Body(new ZodValidationPipe(inviteMemberSchema)) body: InviteMemberInput,
  ) {
    return this.workspacesService.inviteMember(ctx.workspaceId, body);
  }

  @Patch(":workspaceId/members/:memberId")
  @UseGuards(WorkspaceAccessGuard)
  @Roles("ADMIN")
  updateRole(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Param("memberId") memberId: string,
    @Body(new ZodValidationPipe(updateMemberRoleSchema))
    body: UpdateMemberRoleInput,
  ) {
    return this.workspacesService.updateMemberRole(
      ctx.workspaceId,
      memberId,
      body,
    );
  }
}
