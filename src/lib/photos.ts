import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

// Where uploaded pictures are saved (all under public/, so they are served as /<folder>/<file>).
// Every folder is created automatically if it does not exist yet.
//   photos/        pictures of units (lessons, books, shop):  {UID}_{n}.avif   (n starts at 0)
//   post_photos/   pictures of board posts:                   {UID}_{n}.avif
//   avatars/       profile pictures, one per user:            {UID}.avif       (UID of the user)
// The three folders are separate because units, posts and users each count their own UIDs from 1.
export type PhotoFolder = "photos" | "post_photos";

export const MAX_PHOTOS = 10;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

const publicDir = (...parts: string[]) => path.join(process.cwd(), "public", ...parts);

export function photosAreValid(files: File[]): boolean {
  return files.length <= MAX_PHOTOS && files.every((f) => f.size <= MAX_PHOTO_BYTES);
}

/** Saves the files as {uid}_0.avif, {uid}_1.avif ... Returns how many were saved. */
export async function savePhotos(folder: PhotoFolder, uid: number, files: File[]): Promise<number> {
  let saved = 0;
  try {
    await mkdir(publicDir(folder), { recursive: true });
    for (const file of files) {
      const avif = await sharp(Buffer.from(await file.arrayBuffer())).rotate().avif().toBuffer();
      await writeFile(publicDir(folder, `${uid}_${saved}.avif`), avif);
      saved++;
    }
  } catch (error) {
    console.error("saving photos failed:", error);
  }
  return saved;
}

/** Removes every saved picture of this item ({uid}_0.avif, {uid}_1.avif ...). */
export async function deletePhotos(folder: PhotoFolder, uid: number): Promise<void> {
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
    await mkdir(publicDir("avatars"), { recursive: true });
    await writeFile(publicDir("avatars", `${uid}.avif`), avif);
    return `/avatars/${uid}.avif`;
  } catch (error) {
    console.error("saving avatar failed:", error);
    return null;
  }
}
