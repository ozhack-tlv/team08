import { connection } from "next/server";
import { photoResponse } from "@/lib/photos";

// GET /photos/<file>.avif -> a stored picture (files already in public/photos/ are served before this runs)
export async function GET(_request: Request, context: { params: Promise<{ file: string }> }) {
  await connection();
  return photoResponse("photos", (await context.params).file);
}
