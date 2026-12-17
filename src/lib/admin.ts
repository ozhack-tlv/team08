import { rm } from "node:fs/promises";
import path from "node:path";
import { sql } from "@/lib/db";
import { currentUsername } from "@/lib/session";

// Deleting is allowed only for a logged-in admin. The user is identified by the signed,
// httpOnly login cookie (see session.ts); users.admin is read from the database each time.
async function adminStatus(): Promise<"ok" | "unauthorized" | "forbidden"> {
  const username = await currentUsername();
  if (!username) return "unauthorized";
  const rows = await sql`select admin from users where username = ${username}`;
  if (!rows.length) return "unauthorized";
  return rows[0].admin === true ? "ok" : "forbidden";
}

/** Handles DELETE {"UID": n} for a post ("post") or a unit ("unit"): lessons, books and shop items. */
export async function adminDelete(kind: "unit" | "post", request: Request): Promise<Response> {
  let uid: number;
  try {
    uid = Number((await request.json()).UID);
  } catch {
    return Response.json({ error: "bad json" }, { status: 400 });
  }
  if (!Number.isInteger(uid)) return Response.json({ error: "bad UID" }, { status: 400 });

  const verdict = await adminStatus();
  if (verdict === "unauthorized") return Response.json({ error: "not logged in" }, { status: 401 });
  if (verdict === "forbidden") return Response.json({ error: "not an admin" }, { status: 403 });

  const rows =
    kind === "unit"
      ? await sql`delete from units where uid = ${uid} returning uid`
      : await sql`delete from posts where uid = ${uid} returning uid`;
  if (!rows.length) return Response.json({ error: "not found" }, { status: 404 });

  // Clean up: likes on this item, and (units) its saved photos {UID}_{n}.avif
  await sql`delete from likes where kind = ${kind} and post_uid = ${uid}`;
  if (kind === "unit") {
    for (let n = 0; n < 10; n++) {
      await rm(path.join(process.cwd(), "public", "photos", `${uid}_${n}.avif`), { force: true }).catch(() => {});
    }
  }
  return Response.json({ UID: uid, deleted: true });
}
