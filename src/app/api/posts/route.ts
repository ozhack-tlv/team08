import { connection } from "next/server";
import { sql } from "@/lib/db";
import { likeOnce, unlikeOnce } from "@/lib/likes";
import { currentUid, currentUser } from "@/lib/session";
import { deleteItem } from "@/lib/delete-item";

// GET /api/posts -> all posts, newest first (the page expects the key "UID")
export async function GET() {
  await connection();
  const me = (await currentUid()) ?? -1;
  // "liked" tells the page whether the logged-in user already liked each post
  const rows = await sql`
    select uid as "UID", author, author_uid, date, title, body, hits, photo_count, tags,
      exists(select 1 from likes l where l.kind = 'post' and l.post_uid = posts.uid and l.user_uid = ${me}) as liked
    from posts order by date desc, uid desc`;
  return Response.json(rows);
}

// POST /api/posts (JSON: title, body, tags) -> create a post (logged-in users only)
// The author is always the logged-in user (stored by UID).
export async function POST(request: Request) {
  await connection();
  const user = await currentUser();
  if (!user) return Response.json({ error: "login required" }, { status: 401 });
  const author = user.username; // display name stored with the post
  const authorUid = user.uid;
  let data: Record<string, unknown>;
  try {
    data = await request.json();
  } catch {
    return Response.json({ error: "bad json" }, { status: 400 });
  }
  const str = (k: string) => (typeof data[k] === "string" ? (data[k] as string).trim() : "");
  const title = str("title");
  const body = str("body");
  const tags = str("tags");

  if (!title || !body) {
    return Response.json({ error: "missing fields" }, { status: 400 });
  }
  if (title.length > 45 || body.length > 400) {
    return Response.json({ error: "field too long" }, { status: 400 });
  }

  const [row] = await sql`
    insert into posts (author, author_uid, title, body, tags)
    values (${author}, ${authorUid}, ${title}, ${body}, ${tags})
    returning uid`;
  return Response.json({ UID: row.uid }, { status: 201 });
}

// PATCH /api/posts  {"UID": 5} -> like the post; {"UID": 5, "unlike": true} -> remove your like
// (logged-in users only, one like per user). DELETE is kept for the admin delete below.
export async function PATCH(request: Request) {
  await connection();
  const userUid = await currentUid();
  if (userUid === null) return Response.json({ error: "login required" }, { status: 401 });
  let uid: number;
  let unlike = false;
  try {
    const data = await request.json();
    uid = Number(data.UID);
    unlike = data.unlike === true;
  } catch {
    return Response.json({ error: "bad json" }, { status: 400 });
  }
  if (!Number.isInteger(uid)) {
    return Response.json({ error: "bad UID" }, { status: 400 });
  }
  if (unlike) {
    const removed = await unlikeOnce("post", uid, userUid);
    if (removed.status === "notliked") return Response.json({ error: "not liked" }, { status: 409 });
    if (removed.status === "notfound") return Response.json({ error: "not found" }, { status: 404 });
    return Response.json({ UID: uid, hits: removed.hits });
  }
  const result = await likeOnce("post", uid, userUid);
  if (result.status === "already") return Response.json({ error: "already liked" }, { status: 409 });
  if (result.status === "notfound") return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ UID: uid, hits: result.hits });
}

// DELETE /api/posts  {"UID": 5} -> deletes the post; for an admin or for the post's author (checked from the login cookie)
export async function DELETE(request: Request) {
  await connection();
  return deleteItem("post", request);
}
