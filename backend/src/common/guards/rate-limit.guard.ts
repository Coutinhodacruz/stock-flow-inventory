import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  SetMetadata,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { AuthenticatedRequest } from "../../auth/auth.types.js";

export interface RateLimitOptions {
  /** Max requests allowed within `windowMs` */
  limit: number;
  /** Sliding window duration in milliseconds */
  windowMs: number;
  /** Bucket scope prefix (e.g. 'auth:login', 'copilot:chat') */
  keyPrefix: string;
}

export const RATE_LIMIT_METADATA_KEY = "stockflow:rate_limit";

export const RateLimit = (options: RateLimitOptions) =>
  SetMetadata(RATE_LIMIT_METADATA_KEY, options);

interface RateBucket {
  count: number;
  resetAt: number;
}

interface IpAwareRequest extends AuthenticatedRequest {
  ip?: string;
  socket?: { remoteAddress?: string };
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  private static readonly buckets = new Map<string, RateBucket>();
  private static lastSweepAt = Date.now();

  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const options = this.reflector.getAllAndOverride<
      RateLimitOptions | undefined
    >(RATE_LIMIT_METADATA_KEY, [context.getHandler(), context.getClass()]);

    if (!options) {
      return true;
    }

    const now = Date.now();
    // Periodically sweep expired buckets to prevent unbounded memory growth
    if (now - RateLimitGuard.lastSweepAt > 60_000) {
      for (const [k, b] of RateLimitGuard.buckets.entries()) {
        if (b.resetAt <= now) {
          RateLimitGuard.buckets.delete(k);
        }
      }
      RateLimitGuard.lastSweepAt = now;
    }

    const req = context.switchToHttp().getRequest<IpAwareRequest>();
    const rawForwarded = req.headers["x-forwarded-for"];
    const forwardedIp = (
      Array.isArray(rawForwarded) ? rawForwarded[0] : rawForwarded
    )
      ?.split(",")[0]
      ?.trim();
    const actorKey =
      req.user?.id ?? forwardedIp ?? req.ip ?? req.socket?.remoteAddress ?? "anon";

    const bucketKey = `${options.keyPrefix}:${actorKey}`;
    const existing = RateLimitGuard.buckets.get(bucketKey);

    if (!existing || existing.resetAt <= now) {
      RateLimitGuard.buckets.set(bucketKey, {
        count: 1,
        resetAt: now + options.windowMs,
      });
      return true;
    }

    if (existing.count >= options.limit) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((existing.resetAt - now) / 1000),
      );
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: `Too many requests. Please retry after ${retryAfterSec}s.`,
          retryAfterSeconds: retryAfterSec,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    existing.count += 1;
    return true;
  }
}
