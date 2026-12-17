import { connection } from "next/server";
import { photoResponse } from "@/lib/photos";

// GET /avatars/<file>.avif -> a stored picture (files already in public/avatars/ are served before this runs)
export async function GET(_request: Request, context: { params: Promise<{ file: string }> }) {
  await connection();
  return photoResponse("avatars", (await context.params).file);
}
