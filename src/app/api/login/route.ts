import { connection } from "next/server";
import { sql } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { startSession } from "@/lib/session";

// POST /api/login (JSON: email, password) -> sets the login cookie
export async function POST(request: Request) {
  await connection();
  let data: Record<string, unknown>;
  try {
    data = await request.json();
  } catch {
    return Response.json({ error: "bad json" }, { status: 400 });
  }
  const email = typeof data.email === "string" ? data.email.trim() : "";
  const password = typeof data.password === "string" ? data.password : "";
  if (!email || !password || email.length > 255 || password.length > 64) {
    return Response.json({ error: "missing fields" }, { status: 400 });
  }

  const rows = await sql`
    select uid, username, password_hash, avatar from users where lower(email) = lower(${email})`;
  // Same answer for "no such email" and "wrong password"
  if (!rows.length || !verifyPassword(password, rows[0].password_hash as string)) {
    return Response.json({ error: "wrong credentials" }, { status: 401 });
  }
  await startSession(rows[0].uid as number);
  return Response.json({ uid: rows[0].uid, username: rows[0].username, avatar: rows[0].avatar });
}
