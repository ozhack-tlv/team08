import { connection } from "next/server";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { sql } from "@/lib/db";

// Photos are saved as public/photos/{UID}_{n}.avif (n starts at 0).
const PHOTOS_DIR = path.join(process.cwd(), "public", "photos");
const MAX_PHOTOS = 10;
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

// GET /api/units  -> all units, newest first (the page expects the key "UID")
export async function GET() {
  await connection();
  const rows = await sql`
    select uid as "UID", author, date, title, body, hits, photo_count, tags, contact
    from units order by date desc, uid desc`;
  return Response.json(rows);
}

// PATCH /api/units  {"UID": 5} -> add one hit (like) to the unit, returns the new count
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
  const rows = await sql`update units set hits = hits + 1 where uid = ${uid} returning hits`;
  if (!rows.length) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ UID: uid, hits: rows[0].hits });
}

// POST /api/units (multipart form) -> create a unit and save its photos
export async function POST(request: Request) {
  await connection();
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "bad form" }, { status: 400 });
  }
  const str = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v.trim() : "";
  };
  const author = str("author");
  const title = str("title");
  const body = str("body");
  const tags = str("tags");
  const contact = str("contact");
  const photos = form
    .getAll("photos")
    .filter((f): f is File => typeof f !== "string" && f.size > 0);

  if (!author || !title || !body || !contact) {
    return Response.json({ error: "missing fields" }, { status: 400 });
  }
  if (author.length > 35 || title.length > 45 || body.length > 400 || contact.length > 55) {
    return Response.json({ error: "field too long" }, { status: 400 });
  }
  if (photos.length > MAX_PHOTOS || photos.some((p) => p.size > MAX_PHOTO_BYTES)) {
    return Response.json({ error: "too many or too large photos" }, { status: 400 });
  }

  const [row] = await sql`
    insert into units (author, title, body, tags, contact, photo_count)
    values (${author}, ${title}, ${body}, ${tags}, ${contact}, 0)
    returning uid`;
  const uid = row.uid as number;

  // Save photos as {UID}_{n}.avif; create the directory if it does not exist.
  let saved = 0;
  try {
    await mkdir(PHOTOS_DIR, { recursive: true });
    for (const photo of photos) {
      const avif = await sharp(Buffer.from(await photo.arrayBuffer()))
        .rotate()
        .avif()
        .toBuffer();
      await writeFile(path.join(PHOTOS_DIR, `${uid}_${saved}.avif`), avif);
      saved++;
    }
  } catch (error) {
    console.error("saving photos failed:", error);
  }
  if (saved) await sql`update units set photo_count = ${saved} where uid = ${uid}`;

  return Response.json({ UID: uid, photos_saved: saved, photos_sent: photos.length }, { status: 201 });
}
