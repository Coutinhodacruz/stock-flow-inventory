import {
  Body,
  Controller,
  ForbiddenException,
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
import { RequirePermissions } from "./permissions.decorator.js";
import { WorkspaceAccessGuard } from "./workspace-access.guard.js";
import { CurrentWorkspace } from "./workspace-context.decorator.js";
import {
  createWorkspaceSchema,
  inviteMemberSchema,
  updateMemberPermissionsSchema,
  updateMemberRoleSchema,
  updateWorkspaceSchema,
  type CreateWorkspaceInput,
  type InviteMemberInput,
  type UpdateMemberPermissionsInput,
  type UpdateMemberRoleInput,
  type UpdateWorkspaceInput,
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
    if (!user.emailVerified) {
      throw new ForbiddenException({
        statusCode: 403,
        code: "EMAIL_NOT_VERIFIED",
        message:
          "Please verify your email address before setting up a workspace.",
      });
    }
    return this.workspacesService.createWorkspace(user.id, body);
  }

  @Get()
  listMine(@CurrentUser() user: AuthenticatedUser) {
    return this.workspacesService.listForUser(user.id);
  }

  // Must stay ABOVE @Get(":workspaceId") so "permissions" is not parsed as a UUID param
  @Get("permissions/catalog")
  getPermissionsCatalog() {
    return this.workspacesService.getPermissionsCatalog();
  }

  @Get(":workspaceId")
  @UseGuards(WorkspaceAccessGuard)
  getOne(@CurrentWorkspace() ctx: WorkspaceRequestContext) {
    return {
      ...ctx.workspace,
      myRole: ctx.role,
      myPermissions: ctx.permissions,
    };
  }

  @Patch(":workspaceId")
  @UseGuards(WorkspaceAccessGuard)
  @RequirePermissions("settings:manage")
  updateWorkspace(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateWorkspaceSchema))
    body: UpdateWorkspaceInput,
  ) {
    return this.workspacesService.updateWorkspace(
      ctx.workspaceId,
      user.id,
      body,
    );
  }

  @Get(":workspaceId/members")
  @UseGuards(WorkspaceAccessGuard)
  @RequirePermissions("team:read")
  listMembers(@CurrentWorkspace() ctx: WorkspaceRequestContext) {
    return this.workspacesService.listMembers(ctx.workspaceId);
  }

  @Post(":workspaceId/members")
  @UseGuards(WorkspaceAccessGuard)
  @RequirePermissions("team:manage")
  inviteMember(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Body(new ZodValidationPipe(inviteMemberSchema)) body: InviteMemberInput,
  ) {
    return this.workspacesService.inviteMember(ctx.workspaceId, body);
  }

  @Patch(":workspaceId/members/:memberId")
  @UseGuards(WorkspaceAccessGuard)
  @RequirePermissions("team:manage")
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

  @Patch(":workspaceId/members/:memberId/permissions")
  @UseGuards(WorkspaceAccessGuard)
  @RequirePermissions("team:manage")
  updatePermissions(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("memberId") memberId: string,
    @Body(new ZodValidationPipe(updateMemberPermissionsSchema))
    body: UpdateMemberPermissionsInput,
  ) {
    return this.workspacesService.updateMemberPermissions(
      ctx.workspaceId,
      memberId,
      user.id,
      body,
    );
  }
}
