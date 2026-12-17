import { connection } from "next/server";
import { sql } from "@/lib/db";
import { currentUid } from "@/lib/session";

// GET /api/chats -> my chats (as seller or buyer), most recent activity first
export async function GET() {
  await connection();
  const me = await currentUid();
  if (me === null) return Response.json({ error: "login required" }, { status: 401 });
  const rows = await sql`
    select c.id, c.unit_uid as "unitUid", un.title,
      o.username as other,
      (select body from messages m where m.chat_id = c.id order by m.id desc limit 1) as last_body,
      coalesce((select sent_at from messages m where m.chat_id = c.id order by m.id desc limit 1), c.created_at) as last_at
    from chats c
    join units un on un.uid = c.unit_uid
    join users o on o.uid = case when c.seller_uid = ${me} then c.buyer_uid else c.seller_uid end
    where c.seller_uid = ${me} or c.buyer_uid = ${me}
    order by last_at desc`;
  return Response.json(rows);
}

// POST /api/chats {"unitUid": 5} -> open (or reuse) my chat with the listing's author
export async function POST(request: Request) {
  await connection();
  const me = await currentUid();
  if (me === null) return Response.json({ error: "login required" }, { status: 401 });
  let unitUid: number;
  try {
    unitUid = Number((await request.json()).unitUid);
  } catch {
    return Response.json({ error: "bad json" }, { status: 400 });
  }
  if (!Number.isInteger(unitUid)) return Response.json({ error: "bad unitUid" }, { status: 400 });
  const found = await sql`select author_uid from units where uid = ${unitUid}`;
  if (found.length === 0) return Response.json({ error: "not found" }, { status: 404 });
  const seller = found[0].author_uid as number | null;
  if (seller === null) return Response.json({ error: "listing has no owner" }, { status: 400 });
  if (seller === me) return Response.json({ error: "own listing" }, { status: 400 });
  const rows = await sql`
    insert into chats (unit_uid, seller_uid, buyer_uid) values (${unitUid}, ${seller}, ${me})
    on conflict (unit_uid, buyer_uid) do update set seller_uid = excluded.seller_uid
    returning id`;
  return Response.json({ id: rows[0].id });
}
