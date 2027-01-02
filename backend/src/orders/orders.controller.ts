import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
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
  createPurchaseOrderSchema,
  createSalesOrderSchema,
  listOrdersQuerySchema,
  transitionOrderStatusSchema,
  type CreatePurchaseOrderInput,
  type CreateSalesOrderInput,
  type ListOrdersQuery,
  type TransitionOrderStatusInput,
} from "./orders.dto.js";
import { OrdersService } from "./orders.service.js";

@Controller("workspaces/:workspaceId")
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
export class OrdersController {
  constructor(
    @Inject(OrdersService) private readonly ordersService: OrdersService,
  ) {}

  // -------------------------------------------------------------------------
  // Sales Orders
  // -------------------------------------------------------------------------

  @Post("sales-orders")
  @RequirePermissions("sales_orders:write")
  createSalesOrder(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createSalesOrderSchema))
    body: CreateSalesOrderInput,
  ) {
    return this.ordersService.createSalesOrder(ctx.workspaceId, user.id, body);
  }

  @Get("sales-orders")
  @RequirePermissions("sales_orders:read")
  listSalesOrders(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Query(new ZodValidationPipe(listOrdersQuerySchema)) query: ListOrdersQuery,
  ) {
    return this.ordersService.listSalesOrders(ctx.workspaceId, query);
  }

  @Get("sales-orders/:orderId")
  @RequirePermissions("sales_orders:read")
  getSalesOrder(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Param("orderId") orderId: string,
  ) {
    return this.ordersService.getSalesOrderById(ctx.workspaceId, orderId);
  }

  @Post("sales-orders/:orderId/status")
  @HttpCode(HttpStatus.OK)
  @RequirePermissions("sales_orders:write")
  transitionSalesOrder(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("orderId") orderId: string,
    @Body(new ZodValidationPipe(transitionOrderStatusSchema))
    body: TransitionOrderStatusInput,
  ) {
    return this.ordersService.transitionSalesOrderStatus(
      ctx.workspaceId,
      orderId,
      user.id,
      body,
    );
  }

  @Get("sales-orders/:orderId/invoice.pdf")
  @RequirePermissions("sales_orders:read")
  async downloadSalesInvoicePdf(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Param("orderId") orderId: string,
  ): Promise<StreamableFile> {
    const { pdfBuffer, fileName } =
      await this.ordersService.generateSalesInvoicePdf(
        ctx.workspaceId,
        ctx.workspace,
        orderId,
      );

    return new StreamableFile(pdfBuffer, {
      type: "application/pdf",
      disposition: `inline; filename="${fileName}"`,
    });
  }

  // -------------------------------------------------------------------------
  // Purchase Orders
  // -------------------------------------------------------------------------

  @Post("purchase-orders")
  @RequirePermissions("purchase_orders:write")
  createPurchaseOrder(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createPurchaseOrderSchema))
    body: CreatePurchaseOrderInput,
  ) {
    return this.ordersService.createPurchaseOrder(
      ctx.workspaceId,
      user.id,
      body,
    );
  }

  @Get("purchase-orders")
  @RequirePermissions("purchase_orders:read")
  listPurchaseOrders(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Query(new ZodValidationPipe(listOrdersQuerySchema)) query: ListOrdersQuery,
  ) {
    return this.ordersService.listPurchaseOrders(ctx.workspaceId, query);
  }

  @Get("purchase-orders/:orderId")
  @RequirePermissions("purchase_orders:read")
  getPurchaseOrder(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Param("orderId") orderId: string,
  ) {
    return this.ordersService.getPurchaseOrderById(ctx.workspaceId, orderId);
  }

  @Post("purchase-orders/:orderId/status")
  @HttpCode(HttpStatus.OK)
  @RequirePermissions("purchase_orders:write")
  transitionPurchaseOrder(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("orderId") orderId: string,
    @Body(new ZodValidationPipe(transitionOrderStatusSchema))
    body: TransitionOrderStatusInput,
  ) {
    return this.ordersService.transitionPurchaseOrderStatus(
      ctx.workspaceId,
      orderId,
      user.id,
      body,
    );
  }

  @Get("purchase-orders/:orderId/purchase-order.pdf")
  @RequirePermissions("purchase_orders:read")
  async downloadPurchaseOrderPdf(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Param("orderId") orderId: string,
  ): Promise<StreamableFile> {
    const { pdfBuffer, fileName } =
      await this.ordersService.generatePurchaseOrderPdf(
        ctx.workspaceId,
        ctx.workspace,
        orderId,
      );

    return new StreamableFile(pdfBuffer, {
      type: "application/pdf",
      disposition: `inline; filename="${fileName}"`,
    });
  }
}
