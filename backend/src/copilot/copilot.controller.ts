import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Res,
  UseGuards,
} from "@nestjs/common";
import type {
  AuthenticatedUser,
  WorkspaceRequestContext,
} from "../auth/auth.types.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import { JwtAuthGuard } from "../auth/jwt-auth.guard.js";
import {
  RateLimit,
  RateLimitGuard,
} from "../common/guards/rate-limit.guard.js";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe.js";
import { RequirePermissions } from "../workspaces/permissions.decorator.js";
import { WorkspaceAccessGuard } from "../workspaces/workspace-access.guard.js";
import { CurrentWorkspace } from "../workspaces/workspace-context.decorator.js";
import {
  copilotChatSchema,
  ingestDocumentSchema,
  type CopilotChatInput,
  type IngestDocumentInput,
} from "./copilot.dto.js";
import { CopilotService } from "./copilot.service.js";

interface SseHttpResponse {
  setHeader(name: string, value: string): void;
  flushHeaders?(): void;
  write(chunk: string): boolean;
  end(): void;
}

@Controller("workspaces/:workspaceId/copilot")
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
export class CopilotController {
  constructor(
    @Inject(CopilotService) private readonly copilotService: CopilotService,
  ) {}

  @Get("suggestions")
  @RequirePermissions("copilot:use")
  getSuggestions() {
    return {
      suggestions: this.copilotService.getPromptSuggestions(),
    };
  }

  @Post("documents")
  @RequirePermissions("copilot:documents:write")
  ingestDocument(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(ingestDocumentSchema))
    body: IngestDocumentInput,
  ) {
    return this.copilotService.ingestDocument(ctx.workspaceId, user.id, body);
  }

  @Get("documents")
  @RequirePermissions("copilot:use")
  listDocuments(@CurrentWorkspace() ctx: WorkspaceRequestContext) {
    return this.copilotService.listDocuments(ctx.workspaceId);
  }

  @Delete("documents/:fileName")
  @RequirePermissions("copilot:documents:write")
  deleteDocument(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("fileName") fileName: string,
  ) {
    return this.copilotService.deleteDocument(
      ctx.workspaceId,
      decodeURIComponent(fileName),
      user.id,
    );
  }

  @Post("chat")
  @HttpCode(HttpStatus.OK)
  @RequirePermissions("copilot:use")
  @UseGuards(RateLimitGuard)
  @RateLimit({ keyPrefix: "copilot:chat", limit: 30, windowMs: 60_000 })
  chat(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Body(new ZodValidationPipe(copilotChatSchema)) body: CopilotChatInput,
  ) {
    return this.copilotService.chat(
      ctx.workspaceId,
      ctx.workspace,
      ctx.permissions,
      body,
    );
  }

  /**
   * Server-Sent Events (SSE) streaming endpoint for the AI Co-Pilot chat drawer UI.
   * Emits `event: meta` (citations & live SQL insights), `event: delta` token chunks, and `event: done`.
   */
  @Post("chat/stream")
  @HttpCode(HttpStatus.OK)
  @RequirePermissions("copilot:use")
  @UseGuards(RateLimitGuard)
  @RateLimit({ keyPrefix: "copilot:stream", limit: 30, windowMs: 60_000 })
  async streamChat(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Body(new ZodValidationPipe(copilotChatSchema)) body: CopilotChatInput,
    @Res() res: SseHttpResponse,
  ): Promise<void> {
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const result = await this.copilotService.chat(
      ctx.workspaceId,
      ctx.workspace,
      ctx.permissions,
      body,
    );

    const writeEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    writeEvent("meta", {
      provider: result.provider,
      citations: result.citations,
      liveInsights: result.liveInsights,
    });

    // Stream answer progressively in readable token segments for smooth chat drawer UX
    const tokens = result.answer.match(/\S+\s*/g) ?? [result.answer];
    const batchSize = 4;
    for (let i = 0; i < tokens.length; i += batchSize) {
      const textChunk = tokens.slice(i, i + batchSize).join("");
      writeEvent("delta", { text: textChunk });
    }

    writeEvent("done", { completed: true });
    res.end();
  }
}
