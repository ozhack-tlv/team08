import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { del, get, list, put } from "@vercel/blob";
import sharp from "sharp";

// Where uploaded pictures are saved. The URLs the page uses are always /<folder>/<file>.avif:
//   photos/        pictures of units (lessons, books, shop):  {UID}_{n}.avif   (n starts at 0)
//   post_photos/   pictures of board posts:                   {UID}_{n}.avif
//   avatars/       profile pictures, one per user:            {UID}.avif       (UID of the user)
// The folders are separate because units, posts and users each count their own UIDs from 1.
//
// Storage: when BLOB_READ_WRITE_TOKEN exists (the live site on Vercel) the files are kept in Vercel
// Blob under the same "folder/file" name. Without it (a computer without the token) they are
// written to public/<folder>/ instead, and the folder is created if it does not exist.
// Either way they are served at /<folder>/<file> (a file in public/ directly, a Blob one through
// the routes in src/app/{photos,post_photos,avatars}).
export type PhotoFolder = "photos" | "post_photos" | "avatars";

export const MAX_PHOTOS = 10;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

const useBlob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);
const publicDir = (...parts: string[]) => path.join(process.cwd(), "public", ...parts);

// A Blob store is either public or private; we find out on the first upload and remember it.
type Access = "public" | "private";
let blobAccess: Access = "public";
const accessOrder = (): Access[] => (blobAccess === "public" ? ["public", "private"] : ["private", "public"]);

export function photosAreValid(files: File[]): boolean {
  return files.length <= MAX_PHOTOS && files.every((f) => f.size <= MAX_PHOTO_BYTES);
}

async function writePhoto(folder: PhotoFolder, name: string, avif: Buffer): Promise<void> {
  if (useBlob()) {
    let lastError: unknown;
    for (const access of accessOrder()) {
      try {
        await put(`${folder}/${name}`, avif, {
          access,
          allowOverwrite: true,
          addRandomSuffix: false,
          contentType: "image/avif",
        });
        blobAccess = access;
        return;
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError;
  }
  await mkdir(publicDir(folder), { recursive: true });
  await writeFile(publicDir(folder, name), avif);
}

/** Saves the files as {uid}_0.avif, {uid}_1.avif ... Returns how many were saved. */
export async function savePhotos(folder: Exclude<PhotoFolder, "avatars">, uid: number, files: File[]): Promise<number> {
  let saved = 0;
  try {
    for (const file of files) {
      const avif = await sharp(Buffer.from(await file.arrayBuffer())).rotate().avif().toBuffer();
      await writePhoto(folder, `${uid}_${saved}.avif`, avif);
      saved++;
    }
  } catch (error) {
    console.error("saving photos failed:", error);
  }
  return saved;
}

/** Removes every saved picture of this item ({uid}_0.avif, {uid}_1.avif ...). */
export async function deletePhotos(folder: Exclude<PhotoFolder, "avatars">, uid: number): Promise<void> {
  if (useBlob()) {
    try {
      const { blobs } = await list({ prefix: `${folder}/${uid}_` });
      if (blobs.length) await del(blobs.map((b) => b.url));
    } catch (error) {
      console.error("deleting photos failed:", error);
    }
  }
  try {
    const names = await readdir(publicDir(folder));
    const mine = new RegExp(`^${uid}_\\d+\\.avif$`);
    await Promise.all(names.filter((n) => mine.test(n)).map((n) => rm(publicDir(folder, n), { force: true })));
  } catch {
    // folder missing or not writable: nothing to remove
  }
}

/** Saves a user's profile picture (256x256) as avatars/{uid}.avif. Returns its URL, or null if it could not be saved. */
export async function saveAvatar(uid: number, image: Buffer): Promise<string | null> {
  try {
    const avif = await sharp(image).rotate().resize(256, 256, { fit: "cover" }).avif().toBuffer();
    await writePhoto("avatars", `${uid}.avif`, avif);
    return `/avatars/${uid}.avif`;
  } catch (error) {
    console.error("saving avatar failed:", error);
    return null;
  }
}

const FILE_RE = /^\d+(_\d+)?\.avif$/;

/** Builds the HTTP response for /<folder>/<file>, reading from Blob (or from disk). 404 if it does not exist. */
export async function photoResponse(folder: PhotoFolder, file: string): Promise<Response> {
  if (!FILE_RE.test(file)) return new Response("Not found", { status: 404 });
  const headers = { "Content-Type": "image/avif", "Cache-Control": "public, max-age=60, stale-while-revalidate=600" };
  if (useBlob()) {
    for (const access of accessOrder()) {
      try {
        const result = await get(`${folder}/${file}`, { access });
        if (result && result.statusCode === 200) {
          blobAccess = access;
          return new Response(result.stream, { headers });
        }
      } catch {
        // wrong access type for this store, try the other one
      }
    }
    return seedFallback(folder, file);
  }
  try {
    return new Response(new Uint8Array(await readFile(publicDir(folder, file))), { headers });
  } catch {
    return seedFallback(folder, file);
  }
}

// Sample pictures that ship with the code live in public/seed/<folder>/ (served as static files).
// If a picture is not in Blob / public/<folder>/, send the browser there (a missing file is a 404 as before).
function seedFallback(folder: PhotoFolder, file: string): Response {
  return new Response(null, { status: 307, headers: { Location: `/seed/${folder}/${file}`, "Cache-Control": "no-store" } });
}

/** Removes a user's profile picture (avatars/{uid}.avif), from Blob and from disk. */
export async function deleteAvatar(uid: number): Promise<void> {
  if (useBlob()) {
    try {
      const { blobs } = await list({ prefix: `avatars/${uid}.avif` });
      if (blobs.length) await del(blobs.map((b) => b.url));
    } catch (error) {
      console.error("deleting avatar failed:", error);
    }
  }
  await rm(publicDir("avatars", `${uid}.avif`), { force: true }).catch(() => {});
}
