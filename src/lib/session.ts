import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

// A login is a signed cookie "<username>.<expires>.<signature>" (httpOnly, 7 days).
// The signing secret comes from the environment and never reaches the browser.
export const SESSION_COOKIE = "session";
const MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

function secret(): string {
  const s = process.env.NEON_AUTH_COOKIE_SECRET;
  if (!s) throw new Error("NEON_AUTH_COOKIE_SECRET is not set");
  return s;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

/** Saves a signed login cookie for this username. */
export async function startSession(username: string) {
  const payload = `${Buffer.from(username).toString("base64url")}.${Date.now() + MAX_AGE_SECONDS * 1000}`;
  (await cookies()).set(SESSION_COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function endSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** Returns the logged-in username, or null if there is no valid login. */
export async function currentUsername(): Promise<string | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const [name, expires, signature] = token.split(".");
  if (!name || !expires || !signature) return null;
  const expected = Buffer.from(sign(`${name}.${expires}`));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  if (Number(expires) < Date.now()) return null;
  return Buffer.from(name, "base64url").toString();
}
