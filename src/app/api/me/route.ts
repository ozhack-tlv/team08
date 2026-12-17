import { connection } from "next/server";
import { sql } from "@/lib/db";
import { currentUser, endSession } from "@/lib/session";

// GET /api/me -> the logged-in user ({ username, avatar }) or { user: null }
export async function GET() {
  await connection();
  const user = await currentUser();
  if (!user) return Response.json({ user: null });
  return Response.json({ user: { uid: user.uid, username: user.username, avatar: user.avatar, admin: user.admin } });
}

// DELETE /api/me -> log out
export async function DELETE() {
  await endSession();
  return Response.json({ ok: true });
}
