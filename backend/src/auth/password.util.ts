import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCb);
const KEY_LENGTH = 64;

/**
 * Hashes a plaintext password with a unique 16-byte random salt using Node's
 * built-in memory-hard `scrypt` KDF. Format: `<hexSalt>:<hexDerivedKey>`.
 */
export async function hashPassword(plainPassword: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = (await scrypt(plainPassword, salt, KEY_LENGTH)) as Buffer;
  return `${salt}:${derivedKey.toString("hex")}`;
}

/**
 * Verifies a plaintext password against a stored `salt:hash` string using
 * `timingSafeEqual` so attackers cannot infer partial matches from response time.
 */
export async function verifyPassword(
  plainPassword: string,
  storedHash: string,
): Promise<boolean> {
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) {
    return false;
  }

  const storedBuffer = Buffer.from(keyHex, "hex");
  if (storedBuffer.length !== KEY_LENGTH) {
    return false;
  }

  const derivedKey = (await scrypt(plainPassword, salt, KEY_LENGTH)) as Buffer;
  return timingSafeEqual(storedBuffer, derivedKey);
}
