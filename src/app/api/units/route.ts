import { connection } from "next/server";
import { sql } from "@/lib/db";
import { deleteItem } from "@/lib/delete-item";
import { deletePhotos, photosAreValid, savePhotos } from "@/lib/photos";
import { likeOnce, unlikeOnce } from "@/lib/likes";
import { currentUid, currentUser } from "@/lib/session";

// GET /api/units  -> all units, newest first (the page expects the key "UID")
export async function GET() {
  await connection();
  const me = (await currentUid()) ?? -1;
  // "liked" tells the page whether the logged-in user already liked each unit
  const rows = await sql`
    select uid as "UID", author, author_uid, date, title, body, hits, photo_count, tags, contact, price,
      exists(select 1 from likes l where l.kind = 'unit' and l.post_uid = units.uid and l.user_uid = ${me}) as liked
    from units order by date desc, uid desc`;
  return Response.json(rows);
}

// PATCH /api/units  {"UID": 5} -> like the unit; {"UID": 5, "unlike": true} -> remove your like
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
    const removed = await unlikeOnce("unit", uid, userUid);
    if (removed.status === "notliked") return Response.json({ error: "not liked" }, { status: 409 });
    if (removed.status === "notfound") return Response.json({ error: "not found" }, { status: 404 });
    return Response.json({ UID: uid, hits: removed.hits });
  }
  const result = await likeOnce("unit", uid, userUid);
  if (result.status === "already") return Response.json({ error: "already liked" }, { status: 409 });
  if (result.status === "notfound") return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ UID: uid, hits: result.hits });
}

// POST /api/units (multipart form) -> create a unit and save its photos
export async function POST(request: Request) {
  await connection();
  // Only logged-in users can post, and the author is always the logged-in user (stored by UID).
  const user = await currentUser();
  if (!user) return Response.json({ error: "login required" }, { status: 401 });
  const author = user.username; // display name stored with the post
  const authorUid = user.uid;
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
  const title = str("title");
  const body = str("body");
  const tags = str("tags");
  // Contact details are optional: when left empty the author's email is used.
  const contact = str("contact") || user.email;
  const photos = form
    .getAll("photos")
    .filter((f): f is File => typeof f !== "string" && f.size > 0);

  if (!title || !body) {
    return Response.json({ error: "missing fields" }, { status: 400 });
  }
  if (title.length > 45 || body.length > 400) {
    return Response.json({ error: "field too long" }, { status: 400 });
  }
  // contact is limited to 55 characters; a longer email cannot be used as the default
  if (contact.length > 55) {
    return Response.json({ error: "contact too long" }, { status: 400 });
  }
  if (!photosAreValid(photos)) {
    return Response.json({ error: "too many or too large photos" }, { status: 400 });
  }

  // A private-lesson unit must say how much one lesson costs (0 is allowed, e.g. volunteering).
  let price: number | null = null;
  if (tags.split(",").map((t) => t.trim()).includes("שיעור_פרטי")) {
    const raw = str("price");
    if (!/^\d{1,4}$/.test(raw)) {
      return Response.json({ error: "price required" }, { status: 400 });
    }
    price = Number(raw);
  }

  const [row] = await sql`
    insert into units (author, author_uid, title, body, tags, contact, photo_count, price)
    values (${author}, ${authorUid}, ${title}, ${body}, ${tags}, ${contact}, 0, ${price})
    returning uid`;
  const uid = row.uid as number;

  // Save photos as photos/{UID}_{n}.avif (the folder is created if it does not exist)
  const saved = await savePhotos("photos", uid, photos);
  if (saved) await sql`update units set photo_count = ${saved} where uid = ${uid}`;

  return Response.json({ UID: uid, photos_saved: saved, photos_sent: photos.length }, { status: 201 });
}

// DELETE /api/units  {"UID": 5} -> deletes a lesson / book / shop item; for an admin or for the item's author
export async function DELETE(request: Request) {
  await connection();
  return deleteItem("unit", request);
}

// PUT /api/units (multipart form: UID, title, body, tags, contact, price?, photos?) -> edit your own unit.
// Only the author may edit (the UID in the login cookie must equal the unit's author_uid).
// New photos, if any are attached, replace the old ones.
export async function PUT(request: Request) {
  await connection();
  const userUid = await currentUid();
  if (userUid === null) return Response.json({ error: "login required" }, { status: 401 });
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
  const uid = Number(str("UID"));
  if (!Number.isInteger(uid)) return Response.json({ error: "bad UID" }, { status: 400 });

  const found = await sql`select author_uid from units where uid = ${uid}`;
  if (!found.length) return Response.json({ error: "not found" }, { status: 404 });
  if (found[0].author_uid !== userUid) return Response.json({ error: "not allowed" }, { status: 403 });

  const title = str("title");
  const body = str("body");
  const tags = str("tags");
  const photos = form.getAll("photos").filter((f): f is File => typeof f !== "string" && f.size > 0);
  if (!title || !body) return Response.json({ error: "missing fields" }, { status: 400 });
  if (title.length > 45 || body.length > 400) return Response.json({ error: "field too long" }, { status: 400 });
  // Contact details are optional: when left empty the author's email is used.
  const [me] = await sql`select email from users where uid = ${userUid}`;
  const contact = str("contact") || (me?.email as string);
  if (!contact || contact.length > 55) return Response.json({ error: "contact too long" }, { status: 400 });
  if (!photosAreValid(photos)) return Response.json({ error: "too many or too large photos" }, { status: 400 });

  let price: number | null = null;
  if (tags.split(",").map((t) => t.trim()).includes("שיעור_פרטי")) {
    const raw = str("price");
    if (!/^\d{1,4}$/.test(raw)) return Response.json({ error: "price required" }, { status: 400 });
    price = Number(raw);
  }

  await sql`update units set title = ${title}, body = ${body}, tags = ${tags}, contact = ${contact}, price = ${price}
            where uid = ${uid}`;
  let saved: number | null = null;
  if (photos.length) {
    await deletePhotos("photos", uid);
    saved = await savePhotos("photos", uid, photos);
    await sql`update units set photo_count = ${saved} where uid = ${uid}`;
  }
  return Response.json({ UID: uid, updated: true, photos_saved: saved, photos_sent: photos.length });
}
