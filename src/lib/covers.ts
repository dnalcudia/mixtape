// Portadas oficiales de las canciones. Solo servidor.
//
// Se buscan en YouTube Music (la misma búsqueda que al descargar) y se guardan en data/covers en dos tamaños: el grande para el
// reproductor y para meterlo en los archivos exportados, el pequeño para las listas.
import { spawn } from "node:child_process";
import { rm } from "node:fs/promises";
import path from "node:path";
import { comparable, coverUrl, dominantHue, pickCover } from "./coverMatch";
import { saveTrackCover, tracksWithoutCover, type StoredTrack } from "./db";
import { COVERS_DIR } from "./paths";
import { searchSongs } from "./youtubeMusic";

const LARGE = 544;
const SMALL = 132; // 44 px en pantalla × 3, para que en Retina se vea nítida
const BATCH = 24;
const WORKERS = 2; // con calma: demasiadas búsquedas seguidas y YouTube las rechaza un rato (403)
const COOLDOWN = 60 * 60 * 1000; // si las rechaza, no se vuelve a preguntar hasta dentro de una hora
const MAX_BYTES = 5_000_000;

export const coverFile = (id: string, size: "large" | "small") =>
  path.join(COVERS_DIR, size === "large" ? `${id}.jpg` : `${id}-s.jpg`);

export async function deleteCover(id: string): Promise<void> {
  await Promise.all([rm(coverFile(id, "large"), { force: true }), rm(coverFile(id, "small"), { force: true })]);
}

// Una sola pasada de ffmpeg con tres salidas: las dos portadas (JPEG normal, que entienden todos los estéreos) y una
// miniatura de 32 × 32 en píxeles sueltos, de la que se saca el color.
function processImage(image: Buffer, id: string): Promise<number | null> {
  const square = (size: number) => ["-map", "0:v:0", "-vf", `scale=${size}:${size}:force_original_aspect_ratio=increase,crop=${size}:${size}`];
  const jpeg = ["-frames:v", "1", "-pix_fmt", "yuvj420p", "-q:v", "3", "-update", "1"];
  const args = [
    "-hide_banner", "-loglevel", "error", "-y", "-i", "pipe:0",
    ...square(LARGE), ...jpeg, coverFile(id, "large"),
    ...square(SMALL), ...jpeg, coverFile(id, "small"),
    ...square(32), "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1",
  ];
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", args, { timeout: 20_000 });
    const pixels: Buffer[] = [];
    let stderr = "";
    child.stdout.on("data", (c: Buffer) => pixels.push(c));
    child.stderr.on("data", (c: Buffer) => (stderr += c.toString()));
    child.on("error", reject);
    child.stdin.on("error", () => {}); // ffmpeg cerró antes de leerlo todo: el fallo ya se ve en "close"
    child.on("close", (code) => (code === 0 ? resolve(dominantHue(Buffer.concat(pixels))) : reject(new Error(stderr.trim()))));
    child.stdin.end(image);
  });
}

// En globalThis: en desarrollo, Next recarga los módulos y se perdería
const shared = globalThis as unknown as { mixtapeCovers?: Promise<CoverBatch>; mixtapeCoversRetryAt?: number };
const resting = () => Date.now() < (shared.mixtapeCoversRetryAt ?? 0);

// Busca y guarda la portada. Nunca lanza: una canción sin portada sigue siendo una canción.
// true = ya se sabe (la tiene, o no existe); false = no se pudo mirar (sin conexión…) y se intentará otro día.
export async function findCover(track: Pick<StoredTrack, "id" | "title" | "artist">): Promise<boolean> {
  if (resting()) return false;
  try {
    const songs = await searchSongs(`${comparable(track.title)} ${track.artist.split(",")[0]}`);
    if (songs === null) {
      shared.mixtapeCoversRetryAt = Date.now() + COOLDOWN;
      return false;
    }
    const found = pickCover(songs, track);
    const url = found && coverUrl(found, LARGE);
    if (!url) {
      saveTrackCover(track.id, false, null);
      return true;
    }
    const response = await fetch(url, { signal: AbortSignal.timeout(8_000), redirect: "error" });
    if (!response.ok) return false;
    const image = Buffer.from(await response.arrayBuffer());
    if (image.length > MAX_BYTES) return false;
    saveTrackCover(track.id, true, await processImage(image, track.id));
    return true;
  } catch (err) {
    console.warn(`No se pudo guardar la portada de «${track.title}»:`, (err as Error).message);
    return false;
  }
}

export type CoverBatch = { done: number; remaining: number };

async function runBatch(): Promise<CoverBatch> {
  const pending = tracksWithoutCover();
  const batch = pending.slice(0, BATCH);
  let done = 0;
  const worker = async () => {
    for (let track = batch.shift(); track && !resting(); track = batch.shift()) if (await findCover(track)) done++;
  };
  await Promise.all(Array.from({ length: WORKERS }, worker));
  return { done, remaining: pending.length - done };
}

// Portadas de las canciones que se descargaron antes de que existieran, por tandas. Si dos pestañas lo piden a la vez,
// comparten la misma tanda.
export function findMissingCovers(): Promise<CoverBatch> {
  return (shared.mixtapeCovers ??= runBatch().finally(() => (shared.mixtapeCovers = undefined)));
}
