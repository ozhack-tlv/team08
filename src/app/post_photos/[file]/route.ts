import { connection } from "next/server";
import { photoResponse } from "@/lib/photos";

// GET /post_photos/<file>.avif -> a stored picture (files already in public/post_photos/ are served before this runs)
export async function GET(_request: Request, context: { params: Promise<{ file: string }> }) {
  await connection();
  return photoResponse("post_photos", (await context.params).file);
}
