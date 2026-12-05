// GET /api/tracks/<id>/audio → el audio original, para escucharlo en el navegador.
//
// [id] en la carpeta es un segmento dinámico: /api/tracks/qAbc6BpPghQ/audio → id = "qAbc6BpPghQ".
//
// Soporta peticiones "Range" (pedir solo un trozo del archivo): el navegador las usa
// para saltar a otro punto de la canción sin descargarla entera.
// Con ?format=mp3 convierte al vuelo, para navegadores que no reproducen Opus.
import { spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { getTrack } from "@/lib/db";
import { AUDIO_DIR } from "@/lib/paths";

const YOUTUBE_ID = /^[\w-]{11}$/;

const CONTENT_TYPES: Record<string, string> = {
  ".opus": "audio/ogg", // Opus dentro de un contenedor Ogg
  ".ogg": "audio/ogg",
  ".m4a": "audio/mp4",
  ".webm": "audio/webm",
  ".mp3": "audio/mpeg",
};

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const track = YOUTUBE_ID.test(id) ? getTrack(id) : null;
  if (!track) return new Response("No encontrada", { status: 404 });

  // Solo se sirven archivos de data/audio
  const file = path.resolve(track.filePath);
  if (path.dirname(file) !== AUDIO_DIR) return new Response("No encontrada", { status: 404 });
  const info = await stat(file).catch(() => null);
  if (!info) return new Response("El archivo ya no existe", { status: 404 });

  if (new URL(request.url).searchParams.get("format") === "mp3") return transcodeToMp3(file, request.signal);

  const headers = {
    "Content-Type": CONTENT_TYPES[path.extname(file)] ?? "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Cache-Control": "no-cache",
  };

  // "Range: bytes=1000-" o "bytes=1000-1999"
  const range = request.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
  if (range) {
    const size = info.size;
    const start = range[1] ? Number(range[1]) : Math.max(size - Number(range[2]), 0); // "bytes=-500" = últimos 500
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size || start > end) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    }
    const stream = createReadStream(file, { start, end });
    return new Response(Readable.toWeb(stream) as ReadableStream, {
      status: 206, // Partial Content
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
    });
  }

  return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, {
    headers: { ...headers, "Content-Length": String(info.size) },
  });
}

// Plan B: ffmpeg convierte a MP3 mientras se envía (sin saltos precisos, pero suena en cualquier navegador).
function transcodeToMp3(file: string, signal: AbortSignal): Response {
  const ffmpeg = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", file, "-vn", "-f", "mp3", "-b:a", "192k", "pipe:1"]);
  signal.addEventListener("abort", () => ffmpeg.kill("SIGKILL")); // el navegador cerró: paramos ffmpeg
  return new Response(Readable.toWeb(ffmpeg.stdout) as ReadableStream, {
    headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-cache" },
  });
}
