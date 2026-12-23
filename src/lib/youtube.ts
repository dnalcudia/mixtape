// Habla con yt-dlp. Solo se ejecuta en el servidor.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { cleanTrack } from "./cleanTitle";
import type { SearchSource, Track, UrlInfo } from "./types";
import { friendlyToolError } from "./friendlyError";
import type { ErrorCode } from "@/i18n/dictionaries";
import { searchMusicSongs } from "./youtubeMusic";

const execFileAsync = promisify(execFile);

const VALID_HOSTS = ["youtube.com", "youtu.be", "music.youtube.com"];

// Error con un mensaje apto para mostrar al usuario.
// Su mensaje es un código de error ("notUrl"…) que el navegador traduce
export class YoutubeError extends Error {
  constructor(code: ErrorCode) {
    super(code);
  }
}

// Comprueba que el texto sea una URL de YouTube; si no, lanza un error.
export function parseYoutubeUrl(text: string): URL {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    throw new YoutubeError("notUrl");
  }
  const host = url.hostname.replace(/^www\.|^m\./, "");
  if (!VALID_HOSTS.includes(host)) {
    throw new YoutubeError("notYoutube");
  }
  return url;
}

// Una URL es playlist si apunta a /playlist?list=...
// Un enlace "watch?v=...&list=..." se trata como la canción sola.
function isPlaylist(url: URL): boolean {
  return url.pathname === "/playlist" && url.searchParams.has("list");
}

// Los canales automáticos de YouTube Music se llaman "Artista - Topic".
function cleanChannel(channel: string | undefined): string {
  return (channel ?? "").replace(/ - Topic$/, "");
}

// Forma de los datos que nos interesan del JSON de yt-dlp (trae muchos más campos).
type YtDlpEntry = {
  _type?: string;
  id: string;
  title: string;
  url?: string;
  webpage_url?: string;
  track?: string | null;
  artist?: string | null;
  creator?: string | null;
  channel?: string;
  uploader?: string;
  duration?: number | null;
  entries?: YtDlpEntry[];
};

function toTrack(e: YtDlpEntry): Track {
  const { title, artist } = cleanTrack({
    title: e.title,
    artist: e.artist ?? e.creator ?? cleanChannel(e.channel ?? e.uploader),
    track: e.track,
  });
  return {
    id: e.id,
    url: e.webpage_url ?? e.url ?? `https://www.youtube.com/watch?v=${e.id}`,
    title,
    originalTitle: e.title,
    artist,
    duration: e.duration ?? null,
    cover: `https://i.ytimg.com/vi/${encodeURIComponent(e.id)}/mqdefault.jpg`,
  };
}

const UNAVAILABLE_TITLES = ["[Private video]", "[Deleted video]"];
const PAGE_SIZE = 10;
export const MAX_SEARCH_PAGES = 10; // hasta 100 resultados

// Ejecuta yt-dlp y devuelve su JSON. `notFound` es el código de error si el contenido no existe o es privado.
async function runYtDlp(args: string[], notFound: ErrorCode): Promise<YtDlpEntry> {
  try {
    const { stdout } = await execFileAsync("yt-dlp", ["-J", "--no-warnings", ...args], {
      maxBuffer: 64 * 1024 * 1024, // el JSON de una canción pesa ~1 MB por la lista de formatos
      timeout: 60_000,
    });
    return JSON.parse(stdout);
  } catch (err) {
    const { stderr = "", code } = err as { stderr?: string; code?: string };
    if (code === "ENOENT") throw new YoutubeError(friendlyToolError("yt-dlp", "", code));
    if (/private|unavailable|not available|does not exist/i.test(stderr) && !/country/i.test(stderr))
      throw new YoutubeError(notFound);
    throw new YoutubeError(friendlyToolError("yt-dlp", stderr));
  }
}

function playlistTracks(data: YtDlpEntry): Track[] {
  return (data.entries ?? []).filter((e) => e?.id && !UNAVAILABLE_TITLES.includes(e.title)).map(toTrack);
}

// ¿Es un enlace o texto para buscar?
function looksLikeUrl(text: string): boolean {
  return /^https?:\/\//i.test(text) || /(^|\.)(youtube\.com|youtu\.be)\//i.test(text);
}

// Punto de entrada: un enlace (canción o playlist) o un texto ("artista canción").
// `source` = "youtube" busca directamente en los vídeos, sin pasar por YouTube Music.
export async function fetchInfo(input: string, page = 1, source?: SearchSource): Promise<UrlInfo> {
  const text = input.trim();
  return looksLikeUrl(text) ? fetchUrlInfo(text) : searchTracks(text, page, source === "youtube");
}

// Información de un enlace, sin descargar nada.
async function fetchUrlInfo(text: string): Promise<UrlInfo> {
  const url = parseYoutubeUrl(text.startsWith("http") ? text : `https://${text}`);
  const playlist = isPlaylist(url);

  const data = await runYtDlp(
    // playlist: modo rápido (no abre cada video); canción: ignora el &list= de la URL
    [playlist ? "--flat-playlist" : "--no-playlist", url.toString()],
    "privateOrUnavailable",
  );

  if (data._type === "playlist") {
    return { kind: "playlist", title: data.title, playlistId: data.id, tracks: playlistTracks(data) };
  }
  const track = toTrack(data);
  return { kind: "track", title: track.title, tracks: [track] };
}

// Búsqueda por texto. Primero en YouTube Music: sus canciones son el audio oficial del disco.
// Si ahí no hay nada que encaje (o no responde), se busca en los vídeos de YouTube.
async function searchTracks(query: string, page: number, videosOnly: boolean): Promise<UrlInfo> {
  if (query.length < 2) throw new YoutubeError("tooShort");
  const clean = query.slice(0, 200);

  let fallback: UrlInfo["fallback"];
  if (!videosOnly) {
    const music = await searchMusicSongs(clean);
    if (music?.length) {
      // Una sola página (hasta 20): para más, "buscar en vídeos de YouTube"
      return { kind: "search", title: clean, tracks: music, page: 1, hasMore: false, source: "youtube-music" };
    }
    fallback = music ? "not-found" : "unavailable";
  }
  return { ...(await searchVideos(clean, page)), fallback };
}

// Vídeos de YouTube. "ytsearch20:texto" es una "playlist" virtual de yt-dlp con los 20 primeros resultados;
// --playlist-items 11:20 se queda con la página 2.
async function searchVideos(clean: string, page: number): Promise<UrlInfo> {
  const first = (page - 1) * PAGE_SIZE + 1;
  const last = page * PAGE_SIZE;
  const data = await runYtDlp(
    ["--flat-playlist", "--playlist-items", `${first}:${last}`, `ytsearch${last}:${clean}`],
    "noResults",
  );
  const found = data.entries?.length ?? 0;
  // Sin duración suelen ser directos o canales: no sirven como canción
  const tracks = playlistTracks(data).filter((t) => t.duration);
  if (tracks.length === 0) throw new YoutubeError(page > 1 ? "noMoreResults" : "noResults");
  return {
    kind: "search",
    title: clean,
    tracks,
    page,
    hasMore: found === PAGE_SIZE && page < MAX_SEARCH_PAGES,
    source: "youtube",
  };
}
