import { createHmac, timingSafeEqual } from "node:crypto";

export interface AccessTokenPayload {
  /** User UUID */
  sub: string;
  email: string;
  iat: number;
  exp: number;
}

const DEFAULT_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (process.env.NODE_ENV === "production") {
    if (!secret || secret.length < 32) {
      throw new Error(
        "JWT_SECRET (>= 32 chars) must be configured in production",
      );
    }
    return secret;
  }
  if (secret && secret.length >= 16) {
    return secret;
  }
  return "stockflow_dev_jwt_secret_change_in_prod_min_32_chars";
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

function signSegment(unsignedToken: string, secret: string): string {
  return createHmac("sha256", secret).update(unsignedToken).digest("base64url");
}

/**
 * Signs an RFC 7519 HS256 JWT (`header.payload.signature`) using Node's native WebCrypto/HMAC.
 */
export function signAccessToken(
  claims: { sub: string; email: string },
  ttlSeconds = DEFAULT_TTL_SECONDS,
): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: claims.sub,
      email: claims.email,
      iat: now,
      exp: now + ttlSeconds,
    } satisfies AccessTokenPayload),
  );

  const unsigned = `${header}.${payload}`;
  const signature = signSegment(unsigned, getJwtSecret());
  return `${unsigned}.${signature}`;
}

/**
 * Verifies an HS256 JWT's signature (in constant time) and checks its `exp` timestamp.
 * Returns `null` if invalid or expired.
 */
export function verifyAccessToken(token: string): AccessTokenPayload | null {
  const parts = token.split(".");
  if (parts.length !== 3) {
    return null;
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  if (!headerB64 || !payloadB64 || !signatureB64) {
    return null;
  }

  const expectedSig = signSegment(`${headerB64}.${payloadB64}`, getJwtSecret());
  const actualBuf = Buffer.from(signatureB64);
  const expectedBuf = Buffer.from(expectedSig);

  if (
    actualBuf.length !== expectedBuf.length ||
    !timingSafeEqual(actualBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const header = JSON.parse(
      Buffer.from(headerB64, "base64url").toString("utf8"),
    ) as { alg?: string; typ?: string };
    if (header.alg !== "HS256") {
      return null;
    }

    const payload = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8"),
    ) as Partial<AccessTokenPayload>;

    const now = Math.floor(Date.now() / 1000);
    if (
      typeof payload.sub !== "string" ||
      typeof payload.email !== "string" ||
      typeof payload.iat !== "number" ||
      typeof payload.exp !== "number" ||
      payload.exp <= now
    ) {
      return null;
    }

    return {
      sub: payload.sub,
      email: payload.email,
      iat: payload.iat,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}
