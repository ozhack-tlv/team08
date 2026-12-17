import { rm } from "node:fs/promises";
import path from "node:path";
import { sql } from "@/lib/db";
import { currentUid } from "@/lib/session";

// Deleting is allowed for (1) an admin, or (2) the author of the item: the UID in the signed login
// cookie (see session.ts) must equal the item's author_uid. Both facts (users.admin, item.author_uid)
// are read from the database on every request; nothing is trusted from the browser except the cookie.

/** Handles DELETE {"UID": n} for a post ("post") or a unit ("unit"): lessons, books and shop items. */
export async function deleteItem(kind: "unit" | "post", request: Request): Promise<Response> {
  let uid: number;
  try {
    uid = Number((await request.json()).UID);
  } catch {
    return Response.json({ error: "bad json" }, { status: 400 });
  }
  if (!Number.isInteger(uid)) return Response.json({ error: "bad UID" }, { status: 400 });

  const userUid = await currentUid();
  if (userUid === null) return Response.json({ error: "not logged in" }, { status: 401 });
  const users = await sql`select admin from users where uid = ${userUid}`;
  if (!users.length) return Response.json({ error: "not logged in" }, { status: 401 });
  const isAdmin = users[0].admin === true;

  const items =
    kind === "unit"
      ? await sql`select author_uid from units where uid = ${uid}`
      : await sql`select author_uid from posts where uid = ${uid}`;
  if (!items.length) return Response.json({ error: "not found" }, { status: 404 });
  const isAuthor = items[0].author_uid !== null && items[0].author_uid === userUid;
  if (!isAdmin && !isAuthor) return Response.json({ error: "not allowed" }, { status: 403 });

  if (kind === "unit") await sql`delete from units where uid = ${uid}`;
  else await sql`delete from posts where uid = ${uid}`;

  // Clean up: likes on this item, and (units) its saved photos {UID}_{n}.avif
  await sql`delete from likes where kind = ${kind} and post_uid = ${uid}`;
  if (kind === "unit") {
    for (let n = 0; n < 10; n++) {
      await rm(path.join(process.cwd(), "public", "photos", `${uid}_${n}.avif`), { force: true }).catch(() => {});
    }
  }
  return Response.json({ UID: uid, deleted: true });
}
