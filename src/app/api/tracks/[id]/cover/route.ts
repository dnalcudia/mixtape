// GET /api/tracks/<id>/cover → la portada (pequeña; con ?size=large, la grande).
import { readFile } from "node:fs/promises";
import { coverFile } from "@/lib/covers";

const YOUTUBE_ID = /^[\w-]{11}$/;

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // El id forma parte del nombre del archivo: validarlo impide salir de data/covers
  if (!YOUTUBE_ID.test(id)) return new Response(null, { status: 404 });
  const size = new URL(request.url).searchParams.get("size") === "large" ? "large" : "small";
  const image = await readFile(coverFile(id, size)).catch(() => null);
  if (!image) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(image), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400" },
  });
}
