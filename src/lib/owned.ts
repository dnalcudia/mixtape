// ¿Tienes ya esta canción? Compara un resultado de búsqueda con la biblioteca. Funciones puras, con tests.
import { normalize } from "./search";

export type OwnedTrack = { id: string; title: string; artist: string };

const clean = (text: string) =>
  normalize(text)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

// Solo se ignoran los invitados: "Hoy (feat. Bad Bunny)" es "Hoy". Un "(Remix)" o "(Live)" sí cuenta: es otra canción
const titleKey = (title: string) =>
  clean(title.replace(/[([]\s*(ft|feat|featuring|con|with)\b.*?[)\]]/gi, " ").replace(/\s(ft|feat)\.?\s.*$/i, " ")) ||
  clean(title);
const artistKeys = (artist: string) => artist.split(/,|&| x /i).map(clean).filter(Boolean);

// Prepara la biblioteca una vez y devuelve la función que busca en ella: la misma canción por id o, si no, una con el
// mismo título y algún artista en común (la misma, bajada de otro sitio).
export function createOwnedLookup(library: OwnedTrack[]): (track: OwnedTrack) => OwnedTrack | null {
  const byId = new Map(library.map((track) => [track.id, track]));
  const byTitle = new Map<string, OwnedTrack[]>();
  for (const track of library) {
    const key = titleKey(track.title);
    byTitle.set(key, [...(byTitle.get(key) ?? []), track]);
  }
  return (track) => {
    const same = byId.get(track.id);
    if (same) return same;
    const artists = new Set(artistKeys(track.artist));
    const candidates = byTitle.get(titleKey(track.title)) ?? [];
    return candidates.find((mine) => artistKeys(mine.artist).some((artist) => artists.has(artist))) ?? null;
  };
}
