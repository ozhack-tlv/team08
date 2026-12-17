import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { sql } from "@/lib/db";

// A login is a signed cookie "<uid>.<expires>.<signature>" (httpOnly, 7 days).
// The user is identified by the numeric UID only (usernames are just display names).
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

/** Saves a signed login cookie for the user with this UID. */
export async function startSession(uid: number) {
  const payload = `${uid}.${Date.now() + MAX_AGE_SECONDS * 1000}`;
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

/** Returns the logged-in user's UID (from the signed cookie), or null if there is no valid login. */
export async function currentUid(): Promise<number | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null; // older cookie formats are treated as logged out
  const [uidText, expires, signature] = parts;
  const expected = Buffer.from(sign(`${uidText}.${expires}`));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  if (Number(expires) < Date.now()) return null;
  const uid = Number(uidText);
  return Number.isInteger(uid) ? uid : null;
}

export type CurrentUser = { uid: number; username: string; email: string; avatar: string | null; admin: boolean };

/** Returns the logged-in user (looked up by UID), or null if not logged in / the user no longer exists. */
export async function currentUser(): Promise<CurrentUser | null> {
  const uid = await currentUid();
  if (uid === null) return null;
  const rows = await sql`select uid, username, email, avatar, admin from users where uid = ${uid}`;
  if (!rows.length) return null;
  return {
    uid: rows[0].uid as number,
    username: rows[0].username as string,
    email: rows[0].email as string,
    avatar: (rows[0].avatar as string | null) ?? null,
    admin: rows[0].admin === true,
  };
}
