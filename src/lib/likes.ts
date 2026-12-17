import "server-only";
import { sql } from "@/lib/db";

export type LikeKind = "unit" | "post";
export type LikeResult =
  | { status: "liked"; hits: number }
  | { status: "already" }
  | { status: "notfound" };

export type UnlikeResult = { status: "unliked"; hits: number } | { status: "notliked" } | { status: "notfound" };

/** Removes this user's like, if they have one. */
export async function unlikeOnce(kind: LikeKind, uid: number, username: string): Promise<UnlikeResult> {
  const removed = await sql`
    delete from likes where username = ${username} and kind = ${kind} and post_uid = ${uid}
    returning 1 as ok`;
  if (!removed.length) return { status: "notliked" };

  const rows =
    kind === "unit"
      ? await sql`update units set hits = greatest(hits - 1, 0) where uid = ${uid} returning hits`
      : await sql`update posts set hits = greatest(hits - 1, 0) where uid = ${uid} returning hits`;
  if (!rows.length) return { status: "notfound" };
  return { status: "unliked", hits: rows[0].hits as number };
}

/** Adds one like from this user. A user can like a given post only once. */
export async function likeOnce(kind: LikeKind, uid: number, username: string): Promise<LikeResult> {
  // The primary key (username, kind, post_uid) makes a second like a no-op.
  const inserted = await sql`
    insert into likes (username, kind, post_uid) values (${username}, ${kind}, ${uid})
    on conflict do nothing returning 1 as ok`;
  if (!inserted.length) return { status: "already" };

  const rows =
    kind === "unit"
      ? await sql`update units set hits = hits + 1 where uid = ${uid} returning hits`
      : await sql`update posts set hits = hits + 1 where uid = ${uid} returning hits`;
  if (!rows.length) {
    await sql`delete from likes where username = ${username} and kind = ${kind} and post_uid = ${uid}`;
    return { status: "notfound" };
  }
  return { status: "liked", hits: rows[0].hits as number };
}
