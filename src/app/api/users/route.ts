import { connection } from "next/server";
import { sql } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import { deleteAvatar } from "@/lib/photos";

// Everything here is for admins only (see requireAdmin in src/lib/admin.ts).

// GET /api/users -> every user (admin panel list)
export async function GET() {
  await connection();
  const admin = await requireAdmin();
  if (admin instanceof Response) return admin;
  const rows = await sql`
    select uid as "UID", username, email, admin, avatar from users order by uid`;
  return Response.json(rows);
}

async function readUid(request: Request): Promise<number | null> {
  try {
    const uid = Number((await request.json()).UID);
    return Number.isInteger(uid) ? uid : null;
  } catch {
    return null;
  }
}

// PATCH /api/users {"UID": 5} -> make that user an admin
export async function PATCH(request: Request) {
  await connection();
  const admin = await requireAdmin();
  if (admin instanceof Response) return admin;
  const uid = await readUid(request);
  if (uid === null) return Response.json({ error: "bad UID" }, { status: 400 });
  const rows = await sql`update users set admin = true where uid = ${uid} returning uid`;
  if (!rows.length) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ UID: uid, admin: true });
}

// DELETE /api/users {"UID": 5} -> delete that user (not yourself)
export async function DELETE(request: Request) {
  await connection();
  const admin = await requireAdmin();
  if (admin instanceof Response) return admin;
  const uid = await readUid(request);
  if (uid === null) return Response.json({ error: "bad UID" }, { status: 400 });
  if (uid === admin.uid) return Response.json({ error: "cannot delete yourself" }, { status: 409 });

  const found = await sql`select uid from users where uid = ${uid}`;
  if (!found.length) return Response.json({ error: "not found" }, { status: 404 });

  // Their likes disappear with them (likes.user_uid cascades), so take them off the like counters first.
  await sql`update units set hits = greatest(hits - 1, 0)
            where uid in (select post_uid from likes where user_uid = ${uid} and kind = 'unit')`;
  await sql`update posts set hits = greatest(hits - 1, 0)
            where uid in (select post_uid from likes where user_uid = ${uid} and kind = 'post')`;
  // Chats and messages of this user cascade; their posts stay (author_uid becomes empty).
  await sql`delete from users where uid = ${uid}`;
  await deleteAvatar(uid);
  return Response.json({ UID: uid, deleted: true });
}
