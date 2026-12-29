import { Module } from "@nestjs/common";
import { RateLimitGuard } from "../common/guards/rate-limit.guard.js";
import { AuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";
import { JwtAuthGuard } from "./jwt-auth.guard.js";

@Module({
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard, RateLimitGuard],
  exports: [AuthService, JwtAuthGuard],
})
export class AuthModule {}
