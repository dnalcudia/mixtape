// Búsqueda de canciones en YouTube Music. Solo se ejecuta en el servidor.
//
// YouTube Music no tiene una API pública. Su web habla con una API interna ("youtubei") a la que se le manda un JSON;
// yt-dlp usa la misma. Le pedimos lo que pide la web al buscar con el filtro "Canciones" y leemos de la respuesta
// título, artistas y duración.
//
// Como es interna, YouTube puede cambiarla sin avisar. Por eso aquí nada lanza errores: si algo sale mal se
// devuelve null y la búsqueda pasa a los vídeos normales de YouTube.
import { cleanTrack } from "./cleanTitle";
import { coverUrl } from "./coverMatch";
import { filterByQuery, normalize } from "./search";
import type { Track } from "./types";

const ENDPOINT = "https://music.youtube.com/youtubei/v1/search?prettyPrint=false";
const SONGS_FILTER = "EgWKAQIIAWoQEAMQBBAJEAoQBRAREBAQFQ%3D%3D"; // el filtro "Canciones" de la web, codificado
const TIMEOUT_MS = 5_000;
export const MAX_MUSIC_RESULTS = 20; // lo que trae una respuesta de YouTube Music

// Versiones que casi nunca son "la canción": se descartan salvo que se busquen a propósito
const UNWANTED = ["karaoke", "instrumental", "cover", "8d", "slowed", "sped up", "nightcore"];

export type MusicSong = { id: string; title: string; artists: string; duration: number | null; cover?: string };

// "3:27" → 207; "1:02:03" → 3723
function parseDuration(text: string): number | null {
  if (!/^\d+(:\d{2}){1,2}$/.test(text)) return null;
  return text.split(":").reduce((total, part) => total * 60 + Number(part), 0);
}

// Lee las canciones de la respuesta de YouTube Music.
// Cada resultado es un "musicResponsiveListItemRenderer" con columnas de texto:
//   [0] título · [1] "Artistas • Álbum • 3:27" (a veces también "• 1,8 M reproducciones")
// Se buscan en todo el JSON en lugar de seguir una ruta fija: así un cambio en el envoltorio no rompe nada.
export function parseMusicResponse(data: unknown): MusicSong[] {
  const items: Record<string, unknown>[] = [];
  JSON.stringify(data, (key, value) => {
    if (key === "musicResponsiveListItemRenderer") items.push(value);
    return value;
  });

  const songs: MusicSong[] = [];
  for (const item of items) {
    type Column = { musicResponsiveListItemFlexColumnRenderer?: { text?: { runs?: { text: string }[] } } };
    const columns = ((item.flexColumns as Column[] | undefined) ?? []).map(
      (c) => c.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.map((r) => r.text).join("") ?? "",
    );
    const id = (item.playlistItemData as { videoId?: string } | undefined)?.videoId;
    type Thumbnail = { musicThumbnailRenderer?: { thumbnail?: { thumbnails?: { url?: string }[] } } };
    const cover = (item.thumbnail as Thumbnail | undefined)?.musicThumbnailRenderer?.thumbnail?.thumbnails?.at(-1)?.url;
    const [title, details = ""] = columns;
    if (!id || !/^[\w-]{11}$/.test(id) || !title) continue;
    const parts = details.split(" • ").map((p) => p.trim());
    songs.push({
      id,
      title,
      artists: parts[0] ?? "",
      duration: parts.map(parseDuration).find((d) => d !== null) ?? null,
      cover,
    });
  }
  return songs;
}

// Se queda con las que encajan con la búsqueda (todas sus palabras, en título o artistas; con erratas si hace falta) y no son
// karaoke, etc.
export function relevantSongs(songs: MusicSong[], query: string): MusicSong[] {
  // Si la búsqueda pide una de esas versiones ("titi karaoke"), no se descarta ninguna
  const q = normalize(query);
  const unwanted = UNWANTED.some((word) => q.includes(word)) ? [] : UNWANTED;
  const seen = new Set<string>();
  const wanted = songs.filter((s) => !unwanted.some((word) => new RegExp(`\\b${word}\\b`).test(normalize(s.title))));
  return filterByQuery(wanted, (s) => `${s.title} ${s.artists}`, query)
    .filter((s) => !seen.has(s.id) && Boolean(seen.add(s.id)))
    .slice(0, MAX_MUSIC_RESULTS);
}

function toTrack(song: MusicSong): Track {
  const { title, artist } = cleanTrack({ title: song.title, artist: song.artists, track: song.title });
  return {
    id: song.id,
    url: `https://music.youtube.com/watch?v=${song.id}`,
    title,
    originalTitle: `${song.artists} - ${song.title}`,
    artist,
    duration: song.duration,
    source: "youtube-music",
    cover: (song.cover && coverUrl(song.cover, 132)) ?? undefined,
  };
}

// Lo que responde YouTube Music, sin filtrar. null = no respondió (o cambió su formato).
export async function searchSongs(query: string): Promise<MusicSong[] | null> {
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://music.youtube.com" },
      body: JSON.stringify({
        // hl "en": los créditos llegan como "feat." y "&", que la limpieza de títulos ya entiende
        context: { client: { clientName: "WEB_REMIX", clientVersion: "1.20241127.01.00", hl: "en" } },
        query,
        params: SONGS_FILTER,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parseMusicResponse(await res.json());
  } catch (err) {
    console.warn("YouTube Music no respondió:", (err as Error).message);
    return null;
  }
}

// Canciones que encajan con la búsqueda. [] = YouTube Music respondió pero no tiene la canción; null = no respondió.
export async function searchMusicSongs(query: string): Promise<Track[] | null> {
  const songs = await searchSongs(query);
  return songs && relevantSongs(songs, query).map(toTrack);
}
