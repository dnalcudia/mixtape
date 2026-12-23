// Escuchar 30 segundos de una canción antes de descargarla. Solo servidor.
//
// El audio de YouTube no sirve para esto: YouTube hace esperar unos 5 s antes de darlo (9 s en total desde el clic).
// Apple ofrece un avance oficial de casi cualquier canción, con una búsqueda pública y sin clave (~0,4 s). Se le envían
// título y artista, y solo cuando se pulsa escuchar.
import { pickPreview, type AppleSong } from "./previewMatch";

const TIMEOUT_MS = 6_000;
const MAX_BYTES = 5_000_000;
const CACHE_SIZE = 20; // avances en memoria (~1 MB cada uno): volver a uno ya escuchado es inmediato

type Wanted = { title: string; artist: string; duration: number | null };
const cache = new Map<string, Uint8Array<ArrayBuffer>>();

// La dirección del audio viene de fuera y el servidor la va a abrir: solo servidores de Apple
function isApple(url: string): boolean {
  if (!URL.canParse(url)) return false;
  const { protocol, hostname } = new URL(url);
  return protocol === "https:" && /\.(itunes\.apple|mzstatic)\.com$/.test(hostname);
}

// null = no hay avance de esa misma grabación (o Apple no respondió)
export async function findPreview(track: Wanted): Promise<Uint8Array<ArrayBuffer> | null> {
  const key = JSON.stringify([track.title, track.artist, track.duration]);
  const cached = cache.get(key);
  if (cached) return cached;
  try {
    const term = encodeURIComponent(`${track.title} ${track.artist}`.replace(/[()[\],&]/g, " "));
    const search = await fetch(`https://itunes.apple.com/search?media=music&entity=song&limit=15&term=${term}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!search.ok) return null;
    const { results = [] } = (await search.json()) as { results?: AppleSong[] };
    const url = pickPreview(results, track);
    if (!url || !isApple(url)) return null;

    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: "error" });
    if (!response.ok || Number(response.headers.get("content-length")) > MAX_BYTES) return null;
    const audio = new Uint8Array(await response.arrayBuffer());
    if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value!); // un Map recuerda el orden: sale el más antiguo
    cache.set(key, audio);
    return audio;
  } catch (err) {
    console.warn("Sin avance:", (err as Error).message);
    return null;
  }
}
