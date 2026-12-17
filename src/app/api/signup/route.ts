import { connection } from "next/server";
import sharp from "sharp";
import { sql } from "@/lib/db";
import { checkEmailExists } from "@/lib/email-check";
import { hashPassword, validatePassword } from "@/lib/password";
import { startSession } from "@/lib/session";
import { saveAvatar } from "@/lib/photos";

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const USERNAME_RE = /^[\p{L}\p{N}_]{3,20}$/u; // users.username is varchar(20)
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// POST /api/signup (multipart form: username, email, password, avatar?) -> create a user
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
  const username = str("username");
  const email = str("email");
  const rawPassword = form.get("password");
  const password = typeof rawPassword === "string" ? rawPassword : "";
  const avatarFile = form.get("avatar");

  if (!username || !email || !password) {
    return Response.json({ error: "missing fields" }, { status: 400 });
  }
  if (!USERNAME_RE.test(username)) {
    return Response.json({ error: "bad username" }, { status: 400 });
  }
  if (email.length > 255 || !EMAIL_RE.test(email)) {
    return Response.json({ error: "bad email" }, { status: 400 });
  }
  const passwordError = validatePassword(password);
  if (passwordError) {
    return Response.json({ error: "bad password", message: passwordError }, { status: 400 });
  }

  // Optional profile picture: resized to 256x256 and stored as a small data URL.
  let avatarImage: Buffer | null = null;
  if (typeof avatarFile !== "string" && avatarFile && avatarFile.size > 0) {
    if (avatarFile.size > MAX_AVATAR_BYTES) {
      return Response.json({ error: "avatar too large" }, { status: 400 });
    }
    try {
      avatarImage = Buffer.from(await avatarFile.arrayBuffer());
      await sharp(avatarImage).metadata(); // throws if it is not a readable image
    } catch {
      return Response.json({ error: "bad avatar" }, { status: 400 });
    }
  }

  // Usernames may repeat (users are identified by UID); the email is what must be unique (it is the login).
  const taken = await sql`select exists(select 1 from users where lower(email) = lower(${email})) as email_taken`;
  if (taken[0].email_taken) return Response.json({ error: "email taken" }, { status: 409 });

  // The address must be able to receive mail: the domain has mail servers and, when the mail
  // server answers, the mailbox exists (see src/lib/email-check.ts).
  const mail = await checkEmailExists(email);
  if (!mail.ok) {
    return Response.json({ error: mail.reason === "domain" ? "email domain invalid" : "email not found" }, { status: 422 });
  }

  // users.phone is required by the table but the sign-up form does not ask for it.
  try {
    // uid is not listed: the database gives the next number (in order of creation)
    const [created] = await sql`
      insert into users (username, password_hash, phone, email)
      values (${username}, ${hashPassword(password)}, '', ${email})
      returning uid`;
    // Profile picture: saved as avatars/{UID}.avif (folder created if missing) and users.avatar holds its URL.
    // If the disk cannot be written (e.g. on the live host) a small JPEG is stored in the database instead.
    if (avatarImage) {
      let avatar = await saveAvatar(created.uid as number, avatarImage);
      if (!avatar) {
        const jpeg = await sharp(avatarImage).rotate().resize(256, 256, { fit: "cover" }).jpeg({ quality: 80 }).toBuffer();
        avatar = `data:image/jpeg;base64,${jpeg.toString("base64")}`;
      }
      await sql`update users set avatar = ${avatar} where uid = ${created.uid}`;
    }
    await startSession(created.uid as number); // a new user is logged in right away
    return Response.json({ username, uid: created.uid }, { status: 201 });
  } catch (error) {
    // Two people signing up with the same email at the same moment (unique index on lower(email))
    if ((error as { code?: string }).code === "23505") {
      return Response.json({ error: "email taken" }, { status: 409 });
    }
    console.error("signup failed:", error);
    return Response.json({ error: "server error" }, { status: 500 });
  }
}
