import { connection } from "next/server";
import { sql } from "@/lib/db";
import { currentUid } from "@/lib/session";

type Ctx = { params: Promise<{ id: string }> };

// Returns the chat id if the user is a participant, otherwise a ready error response.
async function authorize(ctx: Ctx) {
  const me = await currentUid();
  if (me === null) return { error: Response.json({ error: "login required" }, { status: 401 }) };
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return { error: Response.json({ error: "bad id" }, { status: 400 }) };
  const rows = await sql`select seller_uid, buyer_uid from chats where id = ${id}`;
  if (rows.length === 0) return { error: Response.json({ error: "not found" }, { status: 404 }) };
  if (rows[0].seller_uid !== me && rows[0].buyer_uid !== me) {
    return { error: Response.json({ error: "forbidden" }, { status: 403 }) };
  }
  return { me, id };
}

// GET /api/chats/5/messages?after=12 -> messages newer than id 12 (all if omitted)
export async function GET(request: Request, ctx: Ctx) {
  await connection();
  const auth = await authorize(ctx);
  if (auth.error) return auth.error;
  const after = Number(new URL(request.url).searchParams.get("after")) || 0;
  const rows = await sql`
    select id, sender_uid, body, sent_at from messages
    where chat_id = ${auth.id} and id > ${after} order by id`;
  return Response.json({ me: auth.me, messages: rows });
}

// POST /api/chats/5/messages {"body": "hi"} -> send a message
export async function POST(request: Request, ctx: Ctx) {
  await connection();
  const auth = await authorize(ctx);
  if (auth.error) return auth.error;
  let body: string;
  try {
    body = String((await request.json()).body ?? "").trim();
  } catch {
    return Response.json({ error: "bad json" }, { status: 400 });
  }
  if (!body) return Response.json({ error: "empty" }, { status: 400 });
  if (body.length > 500) return Response.json({ error: "too long" }, { status: 400 });
  const rows = await sql`
    insert into messages (chat_id, sender_uid, body) values (${auth.id}, ${auth.me}, ${body})
    returning id, sender_uid, body, sent_at`;
  return Response.json(rows[0], { status: 201 });
}
