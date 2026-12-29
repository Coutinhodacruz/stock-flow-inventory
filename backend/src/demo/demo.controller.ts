import {
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  UseGuards,
} from "@nestjs/common";
import {
  RateLimit,
  RateLimitGuard,
} from "../common/guards/rate-limit.guard.js";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe.js";
import { demoLoginSchema, type DemoLoginInput } from "./demo.dto.js";
import { DemoService } from "./demo.service.js";

@Controller("auth")
export class DemoController {
  constructor(@Inject(DemoService) private readonly demoService: DemoService) {}

  /**
   * Frictionless 1-click Live Demo login (`POST /auth/demo`).
   * Auto-seeds the "Lagos MegaMart & Tech Hub" workspace on first run and returns a valid JWT
   * for the requested RBAC persona (`ADMIN` default, or `MANAGER` / `VIEWER`).
   */
  @Post("demo")
  @HttpCode(HttpStatus.OK)
  @UseGuards(RateLimitGuard)
  @RateLimit({ keyPrefix: "auth:demo", limit: 30, windowMs: 60_000 })
  demoLogin(
    @Body(new ZodValidationPipe(demoLoginSchema))
    body: DemoLoginInput,
  ) {
    if (process.env.ENABLE_DEMO_MODE === "false") {
      throw new ForbiddenException("Live Demo mode is disabled on this server");
    }
    return this.demoService.loginAsDemoRole(body?.role ?? "ADMIN");
  }
}
