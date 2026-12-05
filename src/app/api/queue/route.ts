// POST /api/queue   → añade canciones a la cola de descargas
// DELETE /api/queue → limpia de la lista las terminadas
import { queue } from "@/lib/queue";
import type { ApiError, QueueJob, Track } from "@/lib/types";

const YOUTUBE_ID = /^[\w-]{11}$/;
const PLAYLIST_ID = /^[\w-]{10,64}$/; // ids de playlist de YouTube: PL…, OLAK5uy_…, UU…

// La playlist de origen es opcional; si llega mal, se ignora (las canciones se descargan igual).
function parsePlaylist(input: unknown): { sourceId: string; name: string } | undefined {
  const p = input as { id?: unknown; name?: unknown } | null;
  if (typeof p?.id !== "string" || !PLAYLIST_ID.test(p.id) || typeof p.name !== "string") return undefined;
  const name = p.name.trim().slice(0, 200);
  return name ? { sourceId: p.id, name } : undefined;
}

// No nos fiamos de lo que manda el navegador: validamos cada campo
// y reconstruimos la URL a partir del id.
function parseTrack(input: unknown): Track | null {
  const t = input as Partial<Track>;
  if (typeof t?.id !== "string" || !YOUTUBE_ID.test(t.id)) return null;
  if (typeof t.title !== "string" || typeof t.artist !== "string") return null;
  return {
    id: t.id,
    url: `https://www.youtube.com/watch?v=${t.id}`,
    title: t.title.trim().slice(0, 300) || t.id,
    artist: t.artist.trim().slice(0, 300),
    originalTitle: typeof t.originalTitle === "string" ? t.originalTitle : t.title,
    duration: typeof t.duration === "number" ? t.duration : null,
  };
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const tracks = Array.isArray(body?.tracks) ? body.tracks.map(parseTrack) : [];

  if (tracks.length === 0 || tracks.includes(null)) {
    return Response.json({ error: "Lista de canciones no válida." } satisfies ApiError, {
      status: 400,
    });
  }

  queue.add(tracks, parsePlaylist(body.playlist));
  return Response.json(queue.snapshot() satisfies QueueJob[]);
}

export async function DELETE() {
  queue.clearFinished();
  return Response.json(queue.snapshot() satisfies QueueJob[]);
}
