// Habla con yt-dlp. Solo se ejecuta en el servidor.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { cleanTrack } from "./cleanTitle";
import type { Track, UrlInfo } from "./types";

const execFileAsync = promisify(execFile);

const VALID_HOSTS = ["youtube.com", "youtu.be", "music.youtube.com"];

// Error con un mensaje apto para mostrar al usuario.
export class YoutubeError extends Error {}

// Comprueba que el texto sea una URL de YouTube; si no, lanza un error.
export function parseYoutubeUrl(text: string): URL {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    throw new YoutubeError("Eso no parece una URL.");
  }
  const host = url.hostname.replace(/^www\.|^m\./, "");
  if (!VALID_HOSTS.includes(host)) {
    throw new YoutubeError("Solo se aceptan enlaces de YouTube.");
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
  };
}

const UNAVAILABLE_TITLES = ["[Private video]", "[Deleted video]"];

// Pide a yt-dlp la información de una URL, sin descargar nada.
export async function fetchInfo(text: string): Promise<UrlInfo> {
  const url = parseYoutubeUrl(text);
  const playlist = isPlaylist(url);

  const args = [
    "-J", // imprime toda la info en JSON
    "--no-warnings",
    // playlist: modo rápido (no abre cada video); canción: ignora el &list= de la URL
    playlist ? "--flat-playlist" : "--no-playlist",
    url.toString(),
  ];

  let stdout: string;
  try {
    ({ stdout } = await execFileAsync("yt-dlp", args, {
      maxBuffer: 64 * 1024 * 1024, // el JSON de una canción pesa ~1 MB por la lista de formatos
      timeout: 60_000,
    }));
  } catch (err) {
    const stderr = (err as { stderr?: string }).stderr ?? "";
    if (/private|unavailable|not available/i.test(stderr)) {
      throw new YoutubeError("El video o la playlist es privado o no está disponible.");
    }
    throw new YoutubeError("yt-dlp no pudo leer ese enlace.");
  }

  const data: YtDlpEntry = JSON.parse(stdout);

  if (data._type === "playlist") {
    const tracks = (data.entries ?? [])
      .filter((e) => e?.id && !UNAVAILABLE_TITLES.includes(e.title))
      .map(toTrack);
    return { kind: "playlist", title: data.title, tracks };
  }

  const track = toTrack(data);
  return { kind: "track", title: track.title, tracks: [track] };
}
