// Ordenar canciones por columna, en un sentido o en el otro. Sin efectos: devuelve una lista nueva.
import { camelotRank } from "./camelot";
import type { Locale } from "../i18n/locale";

export type SortKey = "added" | "title" | "artist" | "duration" | "key";
export type SortDirection = "asc" | "desc";
export type Sort = { key: SortKey; direction: SortDirection };

export const DEFAULT_SORT: Sort = { key: "added", direction: "asc" };

type Sortable = { title: string; artist: string; duration: number | null; musicalKey?: string | null };

// Intl.Collator compara texto como lo haría una persona, con el orden alfabético de cada idioma.
// En español: "Ángel" junto a "angel", "ñ" después de "n"; en japonés, el orden de los kana.
// numeric: "Track 2" antes que "Track 10".
const collators = new Map<Locale, Intl.Collator>();
function collatorFor(locale: Locale): Intl.Collator {
  let collator = collators.get(locale);
  if (!collator) collators.set(locale, (collator = new Intl.Collator(locale, { sensitivity: "base", numeric: true })));
  return collator;
}

// "added" = el orden en que llega la lista (la biblioteca: más recientes primero; una carpeta: su orden).
// Con "desc" se invierte. Si dos canciones empatan, se mantiene su orden original (sort es estable).
export function sortTracks<T extends Sortable>(tracks: T[], { key, direction }: Sort, locale: Locale = "es"): T[] {
  const sign = direction === "asc" ? 1 : -1;
  if (key === "added") return direction === "asc" ? [...tracks] : [...tracks].reverse();
  return [...tracks].sort((a, b) => {
    if (key === "duration") {
      // Sin duración conocida: siempre al final, en cualquier sentido
      if (a.duration === null || b.duration === null)
        return (a.duration === null ? 1 : 0) - (b.duration === null ? 1 : 0);
      return (a.duration - b.duration) * sign;
    }
    if (key === "key") {
      // Por la rueda de Camelot (1A, 1B, 2A…). Sin analizar: siempre al final, en cualquier sentido
      const [x, y] = [camelotRank(a.musicalKey), camelotRank(b.musicalKey)];
      if (x === null || y === null) return (x === null ? 1 : 0) - (y === null ? 1 : 0);
      return (x - y) * sign;
    }
    return collatorFor(locale).compare(a[key], b[key]) * sign;
  });
}

// Toda la biblioteca tal como se ve en ella: una carpeta detrás de otra, cada una en su orden, y al final las sueltas.
// Una canción que está en varias carpetas sale solo la primera vez.
export function libraryOrder<T extends Sortable & { id: string }>(
  tracks: T[],
  folders: { trackIds: string[] }[],
  sort: Sort,
  locale: Locale = "es",
): T[] {
  const byId = new Map(tracks.map((t) => [t.id, t]));
  const inFolders = new Set(folders.flatMap((f) => f.trackIds));
  const groups = [
    ...folders.map((f) => f.trackIds.flatMap((id) => byId.get(id) ?? [])),
    tracks.filter((t) => !inFolders.has(t.id)),
  ];
  // Un Set conserva el orden en que entran las cosas y descarta las repetidas
  return [...new Set(groups.flatMap((group) => sortTracks(group, sort, locale)))];
}

// Lee un orden guardado (texto de localStorage) y lo valida: cualquier cosa rara → orden por defecto.
export function parseSort(saved: string | null): Sort {
  const [key, direction] = (saved ?? "").split(":");
  const keys: SortKey[] = ["added", "title", "artist", "duration", "key"];
  if (!keys.includes(key as SortKey) || (direction !== "asc" && direction !== "desc")) return DEFAULT_SORT;
  return { key: key as SortKey, direction };
}
