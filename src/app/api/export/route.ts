// POST /api/export → exporta y responde con el progreso en streaming.
//
// La respuesta es NDJSON: un objeto JSON por línea, que el navegador lee a medida que llega
// (a diferencia de SSE, aquí es una sola petición que termina cuando acaba la exportación).
import { getTrack, type StoredTrack } from "@/lib/db";
import { findDestination, runExport, type ExportEvent } from "@/lib/exporter";
import type { ApiError } from "@/lib/types";
import type { ErrorCode } from "@/i18n/dictionaries";

const YOUTUBE_ID = /^[\w-]{11}$/;

function badRequest(error: ErrorCode) {
  return Response.json({ error } satisfies ApiError, { status: 400 });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);

  // Validación: nada de lo que llega se usa sin comprobar
  const ids: unknown[] = Array.isArray(body?.ids) ? body.ids : [];
  if (ids.length === 0 || !ids.every((id) => typeof id === "string" && YOUTUBE_ID.test(id))) {
    return badRequest("noSongsChosen");
  }
  const tracks = ids.map((id) => getTrack(id as string));
  if (tracks.includes(null)) return badRequest("songGone");

  const format = body.format;
  if (format !== "mp3" && format !== "m4a") return badRequest("invalidFormat");

  const name = typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 100) : "mixtape";
  const destination = await findDestination(String(body.destination));
  if (!destination) return badRequest("destinationGone");

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (event: ExportEvent) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        } catch {
          // el navegador ya se desconectó
        }
      };
      try {
        await runExport(
          {
            tracks: tracks as StoredTrack[],
            name,
            format,
            destination,
            normalize: body.normalize !== false,
            signal: request.signal,
          },
          emit,
        );
      } catch (err) {
        emit({ type: "error", message: (err as Error).message });
      } finally {
        try {
          controller.close();
        } catch {
          // ya cerrado
        }
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache" },
  });
}
