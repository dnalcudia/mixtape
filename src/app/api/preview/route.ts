// GET /api/preview?title=…&artist=…&duration=244 → 30 segundos de la canción (404 si no hay avance de esa grabación).
import { findPreview } from "@/lib/preview";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const title = (params.get("title") ?? "").trim().slice(0, 200);
  const artist = (params.get("artist") ?? "").trim().slice(0, 200);
  const duration = Number(params.get("duration"));
  if (!title || !artist) return new Response(null, { status: 400 });

  const audio = await findPreview({ title, artist, duration: duration > 0 ? duration : null });
  if (!audio) return new Response(null, { status: 404 });

  const headers = { "Content-Type": "audio/mp4", "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600" };
  // Safari pide el audio a trozos (Range) y no lo reproduce si se le manda entero
  const range = request.headers.get("range")?.match(/^bytes=(\d+)-(\d*)$/);
  if (!range) return new Response(audio, { headers });
  const start = Number(range[1]);
  const end = Math.min(range[2] ? Number(range[2]) : Infinity, audio.length - 1);
  if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${audio.length}` } });
  return new Response(audio.slice(start, end + 1), {
    status: 206,
    headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${audio.length}` },
  });
}
