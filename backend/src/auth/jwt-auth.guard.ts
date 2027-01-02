import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { eq } from "drizzle-orm";
import { DRIZZLE_DB } from "../db/db.module.js";
import { users, type Database } from "../db/index.js";
import type { AuthenticatedRequest } from "./auth.types.js";
import { verifyAccessToken } from "./jwt.util.js";

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(@Inject(DRIZZLE_DB) private readonly db: Database) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const rawHeader = request.headers.authorization;
    const authHeader = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new UnauthorizedException(
        "Missing or invalid Authorization Bearer token",
      );
    }

    const token = authHeader.slice("Bearer ".length).trim();
    const payload = verifyAccessToken(token);
    if (!payload) {
      throw new UnauthorizedException("Invalid or expired access token");
    }

    const [user] = await this.db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        avatarUrl: users.avatarUrl,
        emailVerifiedAt: users.emailVerifiedAt,
      })
      .from(users)
      .where(eq(users.id, payload.sub))
      .limit(1);

    if (!user) {
      throw new UnauthorizedException("Account no longer exists");
    }

    request.user = {
      ...user,
      emailVerified: Boolean(user.emailVerifiedAt),
    };
    return true;
  }
}
