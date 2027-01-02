import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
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
  createProductSchema,
  createSupplierSchema,
  createVariantSchema,
  importCatalogCsvSchema,
  listProductsQuerySchema,
  updateProductSchema,
  updateSupplierSchema,
  updateVariantSchema,
  type CreateProductInput,
  type CreateSupplierInput,
  type CreateVariantInput,
  type ImportCatalogCsvInput,
  type ListProductsQuery,
  type UpdateProductInput,
  type UpdateSupplierInput,
  type UpdateVariantInput,
} from "./catalog.dto.js";
import { CatalogService } from "./catalog.service.js";

@Controller("workspaces/:workspaceId")
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
export class CatalogController {
  constructor(
    @Inject(CatalogService) private readonly catalogService: CatalogService,
  ) {}

  // -------------------------------------------------------------------------
  // Suppliers
  // -------------------------------------------------------------------------

  @Post("suppliers")
  @RequirePermissions("suppliers:write")
  createSupplier(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Body(new ZodValidationPipe(createSupplierSchema))
    body: CreateSupplierInput,
  ) {
    return this.catalogService.createSupplier(ctx.workspaceId, body);
  }

  @Get("suppliers")
  @RequirePermissions("suppliers:read")
  listSuppliers(@CurrentWorkspace() ctx: WorkspaceRequestContext) {
    return this.catalogService.listSuppliers(ctx.workspaceId);
  }

  @Patch("suppliers/:supplierId")
  @RequirePermissions("suppliers:write")
  updateSupplier(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Param("supplierId") supplierId: string,
    @Body(new ZodValidationPipe(updateSupplierSchema))
    body: UpdateSupplierInput,
  ) {
    return this.catalogService.updateSupplier(
      ctx.workspaceId,
      supplierId,
      body,
    );
  }

  // -------------------------------------------------------------------------
  // Products & SKU Variants
  // -------------------------------------------------------------------------

  @Post("products")
  @RequirePermissions("products:write")
  createProduct(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createProductSchema)) body: CreateProductInput,
  ) {
    return this.catalogService.createProduct(
      ctx.workspaceId,
      user.id,
      ctx.permissions,
      body,
    );
  }

  @Get("products")
  @RequirePermissions("products:read")
  listProducts(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Query(new ZodValidationPipe(listProductsQuerySchema))
    query: ListProductsQuery,
  ) {
    return this.catalogService.listProducts(
      ctx.workspaceId,
      ctx.permissions,
      query,
    );
  }

  @Get("products/:productId")
  @RequirePermissions("products:read")
  getProduct(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Param("productId") productId: string,
  ) {
    return this.catalogService.getProductById(
      ctx.workspaceId,
      productId,
      ctx.permissions,
    );
  }

  @Patch("products/:productId")
  @RequirePermissions("products:write")
  updateProduct(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Param("productId") productId: string,
    @Body(new ZodValidationPipe(updateProductSchema)) body: UpdateProductInput,
  ) {
    return this.catalogService.updateProduct(ctx.workspaceId, productId, body);
  }

  @Post("products/:productId/variants")
  @RequirePermissions("products:write")
  addVariant(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("productId") productId: string,
    @Body(new ZodValidationPipe(createVariantSchema)) body: CreateVariantInput,
  ) {
    return this.catalogService.addVariantToProduct(
      ctx.workspaceId,
      productId,
      user.id,
      ctx.permissions,
      body,
    );
  }

  @Get("variants/low-stock")
  @RequirePermissions("products:read")
  listLowStock(@CurrentWorkspace() ctx: WorkspaceRequestContext) {
    return this.catalogService.listLowStockVariants(
      ctx.workspaceId,
      ctx.permissions,
    );
  }

  @Patch("variants/:variantId")
  @RequirePermissions("products:write")
  updateVariant(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Param("variantId") variantId: string,
    @Body(new ZodValidationPipe(updateVariantSchema)) body: UpdateVariantInput,
  ) {
    return this.catalogService.updateVariant(
      ctx.workspaceId,
      variantId,
      ctx.permissions,
      body,
    );
  }

  // -------------------------------------------------------------------------
  // Bulk CSV Import & Export
  // -------------------------------------------------------------------------

  @Post("catalog/csv/import")
  @HttpCode(HttpStatus.OK)
  @RequirePermissions("catalog:import")
  importCsv(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(importCatalogCsvSchema))
    body: ImportCatalogCsvInput,
  ) {
    return this.catalogService.importCatalogCsv(
      ctx.workspaceId,
      user.id,
      ctx.permissions,
      body,
    );
  }

  @Get("catalog/csv/export")
  @RequirePermissions("products:read")
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header(
    "Content-Disposition",
    'attachment; filename="stockflow-catalog-export.csv"',
  )
  exportCsv(@CurrentWorkspace() ctx: WorkspaceRequestContext) {
    return this.catalogService.exportCatalogCsv(
      ctx.workspaceId,
      ctx.permissions,
    );
  }
}
