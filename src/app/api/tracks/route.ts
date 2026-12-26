// GET /api/tracks → todas las canciones, con lo que necesita el reproductor para recuperar la cola al recargar.
import { connection } from "next/server";
import type { PlayerTrack } from "@/components/PlayerProvider";
import { listTracks } from "@/lib/db";

export async function GET() {
  await connection(); // datos de cada visita: sin esto, la respuesta quedaría fija al compilar
  return Response.json(
    listTracks().map(({ id, title, artist, duration, loudness, codec, cover, coverHue }) => ({
      id,
      title,
      artist,
      duration,
      loudness: loudness.integrated,
      codec,
      cover,
      coverHue,
    })) satisfies PlayerTrack[],
  );
}
