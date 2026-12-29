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
import { Roles } from "../workspaces/roles.decorator.js";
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
  @Roles("ADMIN", "MANAGER")
  createSupplier(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Body(new ZodValidationPipe(createSupplierSchema))
    body: CreateSupplierInput,
  ) {
    return this.catalogService.createSupplier(ctx.workspaceId, body);
  }

  @Get("suppliers")
  listSuppliers(@CurrentWorkspace() ctx: WorkspaceRequestContext) {
    return this.catalogService.listSuppliers(ctx.workspaceId);
  }

  @Patch("suppliers/:supplierId")
  @Roles("ADMIN", "MANAGER")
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
  @Roles("ADMIN", "MANAGER")
  createProduct(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createProductSchema)) body: CreateProductInput,
  ) {
    return this.catalogService.createProduct(
      ctx.workspaceId,
      user.id,
      ctx.role,
      body,
    );
  }

  @Get("products")
  listProducts(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Query(new ZodValidationPipe(listProductsQuerySchema))
    query: ListProductsQuery,
  ) {
    return this.catalogService.listProducts(ctx.workspaceId, ctx.role, query);
  }

  @Get("products/:productId")
  getProduct(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Param("productId") productId: string,
  ) {
    return this.catalogService.getProductById(
      ctx.workspaceId,
      productId,
      ctx.role,
    );
  }

  @Patch("products/:productId")
  @Roles("ADMIN", "MANAGER")
  updateProduct(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Param("productId") productId: string,
    @Body(new ZodValidationPipe(updateProductSchema)) body: UpdateProductInput,
  ) {
    return this.catalogService.updateProduct(ctx.workspaceId, productId, body);
  }

  @Post("products/:productId/variants")
  @Roles("ADMIN", "MANAGER")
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
      ctx.role,
      body,
    );
  }

  @Get("variants/low-stock")
  listLowStock(@CurrentWorkspace() ctx: WorkspaceRequestContext) {
    return this.catalogService.listLowStockVariants(ctx.workspaceId, ctx.role);
  }

  @Patch("variants/:variantId")
  @Roles("ADMIN", "MANAGER")
  updateVariant(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @Param("variantId") variantId: string,
    @Body(new ZodValidationPipe(updateVariantSchema)) body: UpdateVariantInput,
  ) {
    return this.catalogService.updateVariant(
      ctx.workspaceId,
      variantId,
      ctx.role,
      body,
    );
  }

  // -------------------------------------------------------------------------
  // Bulk CSV Import & Export
  // -------------------------------------------------------------------------

  @Post("catalog/csv/import")
  @HttpCode(HttpStatus.OK)
  @Roles("ADMIN", "MANAGER")
  importCsv(
    @CurrentWorkspace() ctx: WorkspaceRequestContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(importCatalogCsvSchema))
    body: ImportCatalogCsvInput,
  ) {
    return this.catalogService.importCatalogCsv(
      ctx.workspaceId,
      user.id,
      ctx.role,
      body,
    );
  }

  @Get("catalog/csv/export")
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header(
    "Content-Disposition",
    'attachment; filename="stockflow-catalog-export.csv"',
  )
  exportCsv(@CurrentWorkspace() ctx: WorkspaceRequestContext) {
    return this.catalogService.exportCatalogCsv(ctx.workspaceId, ctx.role);
  }
}
