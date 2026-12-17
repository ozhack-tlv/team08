import { connection } from "next/server";
import { sql } from "@/lib/db";
import { currentUsername } from "@/lib/session";

// GET /api/chats -> my chats (as seller or buyer), most recent activity first
export async function GET() {
  await connection();
  const me = await currentUsername();
  if (!me) return Response.json({ error: "login required" }, { status: 401 });
  const rows = await sql`
    select c.id, c.unit_uid as "unitUid", u.title,
      case when c.seller = ${me} then c.buyer else c.seller end as other,
      (select body from messages m where m.chat_id = c.id order by m.id desc limit 1) as last_body,
      coalesce((select sent_at from messages m where m.chat_id = c.id order by m.id desc limit 1), c.created_at) as last_at
    from chats c join units u on u.uid = c.unit_uid
    where c.seller = ${me} or c.buyer = ${me}
    order by last_at desc`;
  return Response.json(rows);
}

// POST /api/chats {"unitUid": 5} -> open (or reuse) my chat with the listing's author
export async function POST(request: Request) {
  await connection();
  const me = await currentUsername();
  if (!me) return Response.json({ error: "login required" }, { status: 401 });
  let unitUid: number;
  try {
    unitUid = Number((await request.json()).unitUid);
  } catch {
    return Response.json({ error: "bad json" }, { status: 400 });
  }
  if (!Number.isInteger(unitUid)) return Response.json({ error: "bad unitUid" }, { status: 400 });
  const found = await sql`select author from units where uid = ${unitUid}`;
  if (found.length === 0) return Response.json({ error: "not found" }, { status: 404 });
  const seller = found[0].author as string;
  if (seller.toLowerCase() === me.toLowerCase()) {
    return Response.json({ error: "own listing" }, { status: 400 });
  }
  const rows = await sql`
    insert into chats (unit_uid, seller, buyer) values (${unitUid}, ${seller}, ${me})
    on conflict (unit_uid, buyer) do update set seller = excluded.seller
    returning id`;
  return Response.json({ id: rows[0].id });
}
