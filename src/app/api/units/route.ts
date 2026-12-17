import { connection } from "next/server";
import { sql } from "@/lib/db";

// GET /api/units  -> all units, newest first (the page expects the key "UID")
export async function GET() {
  await connection();
  const rows = await sql`
    select uid as "UID", author, date, title, body, hits, photo_count, tags, contact
    from units order by date desc, uid desc`;
  return Response.json(rows);
}

// POST /api/units -> create a unit from the posting form
export async function POST(request: Request) {
  await connection();
  let data: Record<string, unknown>;
  try {
    data = await request.json();
  } catch {
    return Response.json({ error: "bad json" }, { status: 400 });
  }
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const author = str(data.author);
  const title = str(data.title);
  const body = str(data.body);
  const tags = str(data.tags);
  const contact = str(data.contact);
  const photoCount = Math.max(0, Math.min(50, Math.trunc(Number(data.photo_count) || 0)));

  if (!author || !title || !body || !contact) {
    return Response.json({ error: "missing fields" }, { status: 400 });
  }
  if (author.length > 35 || title.length > 45 || body.length > 400 || contact.length > 100) {
    return Response.json({ error: "field too long" }, { status: 400 });
  }

  const [row] = await sql`
    insert into units (author, title, body, tags, contact, photo_count)
    values (${author}, ${title}, ${body}, ${tags}, ${contact}, ${photoCount})
    returning uid as "UID"`;
  return Response.json(row, { status: 201 });
}
