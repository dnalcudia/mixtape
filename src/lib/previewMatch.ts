// Elegir el avance de la misma grabación entre los resultados de Apple. Función pura, con tests.
import { sameSong } from "./owned";

export type AppleSong = { trackName?: string; artistName?: string; trackTimeMillis?: number; previewUrl?: string };

const MAX_DIFFERENCE = 4; // segundos: con más, es otra versión (la de radio, un directo…)

// Mejor ninguno que uno equivocado: el avance sirve para decidir si es esta canción.
export function pickPreview(
  songs: AppleSong[],
  track: { title: string; artist: string; duration: number | null },
): string | null {
  const match = songs.find(
    (song) =>
      song.previewUrl &&
      sameSong({ title: song.trackName ?? "", artist: song.artistName ?? "" }, track) &&
      (track.duration === null || Math.abs((song.trackTimeMillis ?? 0) / 1000 - track.duration) <= MAX_DIFFERENCE),
  );
  return match?.previewUrl ?? null;
}
