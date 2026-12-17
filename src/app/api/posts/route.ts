import { connection } from "next/server";
import { sql } from "@/lib/db";

// GET /api/posts -> all posts, newest first (the page expects the key "UID")
export async function GET() {
  await connection();
  const rows = await sql`
    select uid as "UID", author, date, title, body, hits, photo_count, tags
    from posts order by date desc, uid desc`;
  return Response.json(rows);
}

// POST /api/posts (JSON: author, title, body, tags) -> create a post
export async function POST(request: Request) {
  await connection();
  let data: Record<string, unknown>;
  try {
    data = await request.json();
  } catch {
    return Response.json({ error: "bad json" }, { status: 400 });
  }
  const str = (k: string) => (typeof data[k] === "string" ? (data[k] as string).trim() : "");
  const author = str("author");
  const title = str("title");
  const body = str("body");
  const tags = str("tags");

  if (!author || !title || !body) {
    return Response.json({ error: "missing fields" }, { status: 400 });
  }
  if (author.length > 35 || title.length > 45 || body.length > 400) {
    return Response.json({ error: "field too long" }, { status: 400 });
  }

  const [row] = await sql`
    insert into posts (author, title, body, tags)
    values (${author}, ${title}, ${body}, ${tags})
    returning uid`;
  return Response.json({ UID: row.uid }, { status: 201 });
}

// PATCH /api/posts  {"UID": 5} -> add one hit (like), returns the new count
export async function PATCH(request: Request) {
  await connection();
  let uid: number;
  try {
    uid = Number((await request.json()).UID);
  } catch {
    return Response.json({ error: "bad json" }, { status: 400 });
  }
  if (!Number.isInteger(uid)) {
    return Response.json({ error: "bad UID" }, { status: 400 });
  }
  const rows = await sql`update posts set hits = hits + 1 where uid = ${uid} returning hits`;
  if (!rows.length) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ UID: uid, hits: rows[0].hits });
}
