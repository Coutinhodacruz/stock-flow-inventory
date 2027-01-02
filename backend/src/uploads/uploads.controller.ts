import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Param,
  Post,
  Req,
  StreamableFile,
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
  presignProductImageSchema,
  uploadProductImageSchema,
  type PresignProductImageInput,
  type UploadProductImageInput,
} from "./uploads.dto.js";
import { UploadsService } from "./uploads.service.js";

interface IncomingHostRequest {
  protocol?: string;
  headers: Record<string, string | string[] | undefined>;
}

function resolveBaseOrigin(req: IncomingHostRequest): string {
  const configured = process.env.PUBLIC_API_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  const rawHost = req.headers.host;
  const candidateHost =
    (Array.isArray(rawHost) ? rawHost[0] : rawHost)?.trim() ?? "localhost:4000";
  // Defend against Host-Header Injection / SSRF by allowing only valid host:port characters
  const safeHost = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(candidateHost)
    ? candidateHost
    : "localhost:4000";

  const rawProto = req.headers["x-forwarded-proto"];
  const candidateProto = (
    (Array.isArray(rawProto) ? rawProto[0] : rawProto) ??
    req.protocol ??
    "http"
  )
    .split(",")[0]
    .trim()
    .toLowerCase();
  const safeProto = candidateProto === "https" ? "https" : "http";

  return `${safeProto}://${safeHost}`;
}

@Controller()
export class UploadsController {
  constructor(
    @Inject(UploadsService) private readonly uploadsService: UploadsService,
  ) {}

  @Post("workspaces/:workspaceId/uploads/presign")
  @UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
  @RequirePermissions("products:write")
  presignImageUpload(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Req() req: IncomingHostRequest,
    @Body(new ZodValidationPipe(presignProductImageSchema))
    body: PresignProductImageInput,
  ) {
    return this.uploadsService.createPresignedUpload(
      ctx.workspaceId,
      resolveBaseOrigin(req),
      body,
    );
  }

  @Post("workspaces/:workspaceId/uploads/product-image")
  @UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
  @RequirePermissions("products:write")
  uploadProductImage(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: IncomingHostRequest,
    @Body(new ZodValidationPipe(uploadProductImageSchema))
    body: UploadProductImageInput,
  ) {
    return this.uploadsService.uploadProductImage({
      workspaceId: ctx.workspaceId,
      userId: user.id,
      baseOrigin: resolveBaseOrigin(req),
      input: body,
    });
  }

  @Get("uploads/products/:workspaceId/:fileName")
  @Header("X-Content-Type-Options", "nosniff")
  @Header("Content-Security-Policy", "default-src 'none'")
  @Header("Cache-Control", "public, max-age=31536000, immutable")
  async serveProductImage(
    @Param("workspaceId") workspaceId: string,
    @Param("fileName") fileName: string,
  ): Promise<StreamableFile> {
    const { stream, mimeType } =
      await this.uploadsService.openProductImageStream(workspaceId, fileName);
    return new StreamableFile(stream, { type: mimeType });
  }
}
