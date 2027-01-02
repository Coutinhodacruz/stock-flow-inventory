import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import type {
  AuthenticatedUser,
  WorkspaceRequestContext,
} from "../auth/auth.types.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import { JwtAuthGuard } from "../auth/jwt-auth.guard.js";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe.js";
import { RequirePermissions } from "../workspaces/permissions.decorator.js";
import { WorkspaceAccessGuard } from "../workspaces/workspace-access.guard.js";
import { CurrentWorkspace } from "../workspaces/workspace-context.decorator.js";
import {
  listActivityQuerySchema,
  type ListActivityQuery,
} from "./webhooks.dto.js";
import { WebhooksService } from "./webhooks.service.js";

interface RawWebhookRequest {
  headers: Record<string, string | string[] | undefined>;
  rawBody?: Buffer;
  body?: unknown;
}

@Controller()
export class WebhooksController {
  constructor(
    @Inject(WebhooksService) private readonly webhooksService: WebhooksService,
  ) {}

  /**
   * Workspace Admin endpoint to generate or rotate the POS webhook signing secret.
   */
  @Post("workspaces/:workspaceId/webhooks/secret")
  @UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
  @RequirePermissions("webhooks:manage")
  rotateSecret(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.webhooksService.rotateWebhookSecret(ctx.workspaceId, user.id);
  }

  /**
   * Live workspace activity feed & low-stock alerts stream.
   */
  @Get("workspaces/:workspaceId/activity")
  @UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
  @RequirePermissions("activity:read")
  listActivity(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Query(new ZodValidationPipe(listActivityQuerySchema))
    query: ListActivityQuery,
  ) {
    return this.webhooksService.listWorkspaceActivity(ctx.workspaceId, query);
  }

  /**
   * Public external POS / barcode scan webhook endpoint.
   * Authenticated via `x-stockflow-signature: sha256=<hmac>` header rather than a user JWT.
   */
  @Post("webhooks/workspaces/:workspaceId/pos")
  @HttpCode(HttpStatus.OK)
  ingestPosEvent(
    @Param("workspaceId") workspaceId: string,
    @Req() req: RawWebhookRequest,
  ) {
    const rawSig =
      req.headers["x-stockpulse-signature"] ??
      req.headers["x-stockflow-signature"];
    const signatureHeader = Array.isArray(rawSig) ? rawSig[0] : rawSig;
    const rawBody = req.rawBody ?? JSON.stringify(req.body ?? {});

    return this.webhooksService.ingestPosWebhook({
      workspaceId,
      signatureHeader,
      rawBody,
      parsedBody: req.body,
    });
  }
}
