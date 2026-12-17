import { connection } from "next/server";
import { sql } from "@/lib/db";
import { currentUsername, endSession } from "@/lib/session";

// GET /api/me -> the logged-in user ({ username, avatar }) or { user: null }
export async function GET() {
  await connection();
  const username = await currentUsername();
  if (!username) return Response.json({ user: null });
  const rows = await sql`select username, avatar, admin from users where username = ${username}`;
  if (!rows.length) return Response.json({ user: null });
  return Response.json({ user: { username: rows[0].username, avatar: rows[0].avatar, admin: rows[0].admin === true } });
}

// DELETE /api/me -> log out
export async function DELETE() {
  await endSession();
  return Response.json({ ok: true });
}
