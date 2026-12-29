import {
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
} from "@nestjs/common";
import type {
  AuthenticatedRequest,
  WorkspaceRequestContext,
} from "../auth/auth.types.js";

export const CurrentWorkspace = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): WorkspaceRequestContext => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.workspaceContext) {
      throw new ForbiddenException("Workspace context not resolved");
    }
    return request.workspaceContext;
  },
);
