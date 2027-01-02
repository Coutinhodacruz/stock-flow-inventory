import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Post,
  Query,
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
  listLedgerQuerySchema,
  recordMovementSchema,
  type ListLedgerQuery,
  type RecordMovementInput,
} from "./stock-ledger.dto.js";
import { StockLedgerService } from "./stock-ledger.service.js";

@Controller("workspaces/:workspaceId/ledger")
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
export class StockLedgerController {
  constructor(
    @Inject(StockLedgerService)
    private readonly stockLedgerService: StockLedgerService,
  ) {}

  @Post("movements")
  @RequirePermissions("ledger:adjust")
  recordManualMovement(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(recordMovementSchema))
    body: RecordMovementInput,
  ) {
    return this.stockLedgerService.recordMovement({
      workspaceId: ctx.workspaceId,
      variantId: body.variantId,
      movementType: body.movementType,
      quantityDelta: body.quantityDelta,
      referenceType: "MANUAL",
      note: body.note,
      createdBy: user.id,
    });
  }

  @Get()
  @RequirePermissions("ledger:read")
  listMovements(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Query(new ZodValidationPipe(listLedgerQuerySchema))
    query: ListLedgerQuery,
  ) {
    return this.stockLedgerService.listMovements(ctx.workspaceId, query);
  }

  @Get("csv/export")
  @RequirePermissions("ledger:read")
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header(
    "Content-Disposition",
    'attachment; filename="stockflow-ledger-export.csv"',
  )
  exportCsv(@CurrentWorkspace() ctx: WorkspaceRequestContext) {
    return this.stockLedgerService.exportMovementsCsv(ctx.workspaceId);
  }
}
