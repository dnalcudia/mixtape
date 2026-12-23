// Elegir la portada de una canción y sacar su color. Funciones puras, con tests; la descarga está en covers.ts.
import { normalize } from "./search";
import type { MusicSong } from "./youtubeMusic";

// "Hoy (feat. Bad Bunny)" y "Hoy ft. Bad Bunny" → "hoy": sin invitados, paréntesis, acentos ni signos, para comparar títulos escritos de forma distinta
export function comparable(text: string): string {
  const clean = (t: string) =>
    normalize(t)
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  const main = text.replace(/\(.*?\)|\[.*?\]/g, " ").replace(/\s(ft|feat)\.?\s.*$/i, " ");
  return clean(main) || clean(text);
}

const mainArtist = (artist: string) => comparable(artist.split(/,|&/)[0]);
// Palabras enteras: "on" no está en "one more night"
const contains = (text: string, part: string) => part !== "" && ` ${text} `.includes(` ${part} `);

// La portada oficial entre los resultados de YouTube Music: la de esa misma canción o, si se descargó de un vídeo, la de una
// con el mismo título y artista. Mejor ninguna que una equivocada.
export function pickCover(songs: MusicSong[], track: { id: string; title: string; artist: string }): string | null {
  const title = comparable(track.title);
  const artist = mainArtist(track.artist);
  const match =
    songs.find((s) => s.cover && s.id === track.id) ??
    songs.find((s) => s.cover && contains(comparable(s.title), title) && contains(comparable(s.artists), artist));
  return match?.cover ?? null;
}

// El tamaño va al final de la dirección ("…=w120-h120-l90-rj"). Solo se aceptan servidores de imágenes de Google:
// la dirección viene de fuera y el servidor la va a abrir.
export function coverUrl(url: string, size: number): string | null {
  if (!URL.canParse(url)) return null;
  const { protocol, hostname } = new URL(url);
  if (protocol !== "https:" || !/(^|\.)(googleusercontent|ggpht)\.com$/.test(hostname)) return null;
  return `${url.replace(/=[^/=]*$/, "")}=w${size}-h${size}-l90-rj`; // rj: siempre JPEG
}

const BUCKETS = 24; // tonos de 15 en 15 grados
const MIN_COLOR = 0.012; // por debajo (de media por píxel), la portada es casi en blanco y negro

// Tono (0–359) que más pesa en una imagen, o null si casi no tiene color. Recibe los píxeles seguidos: R, G, B, R, G, B…
// Cada píxel suma en su tono según lo vivo que es; los muy oscuros o muy claros no cuentan.
export function dominantHue(rgb: Uint8Array): number | null {
  const weights = new Array<number>(BUCKETS).fill(0);
  const pixels = Math.floor(rgb.length / 3);
  for (let i = 0; i < pixels; i++) {
    const [r, g, b] = [rgb[i * 3] / 255, rgb[i * 3 + 1] / 255, rgb[i * 3 + 2] / 255];
    const max = Math.max(r, g, b);
    const chroma = max - Math.min(r, g, b);
    const lightness = max - chroma / 2;
    if (chroma === 0 || lightness < 0.12 || lightness > 0.9) continue;
    const sector = max === r ? ((g - b) / chroma + 6) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
    weights[Math.floor((sector / 6) * BUCKETS) % BUCKETS] += chroma;
  }
  const top = Math.max(...weights);
  if (pixels === 0 || top / pixels < MIN_COLOR) return null;
  return Math.round((weights.indexOf(top) + 0.5) * (360 / BUCKETS)) % 360;
}
