import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { sql } from "@/lib/db";

// A login is a signed cookie "<username>.<uid>.<expires>.<signature>" (httpOnly, 7 days).
// Older cookies without the uid part ("<username>.<expires>.<signature>") are still accepted.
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

/** Saves a signed login cookie for this user (username + numeric UID). */
export async function startSession(username: string, uid: number) {
  const payload = `${Buffer.from(username).toString("base64url")}.${uid}.${Date.now() + MAX_AGE_SECONDS * 1000}`;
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

/** Returns the verified login ({ username, uid }), or null if there is no valid login. */
export async function currentSession(): Promise<{ username: string; uid: number | null } | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3 && parts.length !== 4) return null;
  const signature = parts[parts.length - 1];
  const payload = parts.slice(0, -1).join(".");
  const expires = parts[parts.length - 2];
  const expected = Buffer.from(sign(payload));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  if (Number(expires) < Date.now()) return null;
  const username = Buffer.from(parts[0], "base64url").toString();
  const uid = parts.length === 4 && Number.isInteger(Number(parts[1])) ? Number(parts[1]) : null;
  return { username, uid };
}

/** Returns the logged-in username, or null if there is no valid login. */
export async function currentUsername(): Promise<string | null> {
  return (await currentSession())?.username ?? null;
}

/** Returns the logged-in user's UID (from the cookie), or null if not logged in. */
export async function currentUid(): Promise<number | null> {
  const session = await currentSession();
  if (!session) return null;
  if (session.uid !== null) return session.uid;
  // Old cookie without a uid: look it up once
  const rows = await sql`select uid from users where username = ${session.username}`;
  return rows.length ? (rows[0].uid as number) : null;
}
