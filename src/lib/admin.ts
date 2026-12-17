import { sql } from "@/lib/db";
import { currentUid } from "@/lib/session";

/**
 * Admin-only actions: the user is identified by the signed login cookie (the UID inside it) and
 * users.admin is read from the database on every request. Returns the admin's UID, or a ready
 * error response (401 = not logged in, 403 = logged in but not an admin).
 */
export async function requireAdmin(): Promise<{ uid: number } | Response> {
  const uid = await currentUid();
  if (uid === null) return Response.json({ error: "not logged in" }, { status: 401 });
  const rows = await sql`select admin from users where uid = ${uid}`;
  if (!rows.length) return Response.json({ error: "not logged in" }, { status: 401 });
  if (rows[0].admin !== true) return Response.json({ error: "not an admin" }, { status: 403 });
  return { uid };
}
