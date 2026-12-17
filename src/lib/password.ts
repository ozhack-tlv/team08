import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

// Passwords are never stored as text: only a salted scrypt hash is saved
// in users.password_hash, in the form "scrypt$<salt hex>$<hash hex>" (104 chars).
// Server-side only (uses node:crypto).

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 64;

/** Returns an error message (Hebrew) or null if the password is acceptable. */
export function validatePassword(password: string): string | null {
  if (password.length < PASSWORD_MIN) return `הסיסמה חייבת להכיל לפחות ${PASSWORD_MIN} תווים`;
  if (password.length > PASSWORD_MAX) return `הסיסמה יכולה להכיל עד ${PASSWORD_MAX} תווים`;
  return null;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 32);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, saltHex, hashHex] = stored.split("$");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = scryptSync(password, Buffer.from(saltHex, "hex"), expected.length);
  return timingSafeEqual(actual, expected);
}
