// Reglas de la exportación que no tocan disco ni procesos (funciones puras, con tests).
import type { Loudness } from "./audio";

export type ExportFormat = "mp3" | "m4a";

// Objetivo de volumen (debe coincidir con la medición de audio.ts)
const TARGET = { I: -14, TP: -1, LRA: 11 };

// Bitrate medio aproximado de cada formato, para estimar cuánto ocupará
const AVERAGE_BITRATE: Record<ExportFormat, number> = {
  mp3: 275_000, // MP3 VBR V0 (medido: ~270 kbps con música actual)
  m4a: 256_000, // AAC 256 kbps
};

const MAX_NAME_LENGTH = 100;

// Nombre de archivo válido en FAT32/exFAT (los formatos típicos de un USB) y en macOS.
export function safeFileName(text: string): string {
  const name = text
    .replace(/[\u0000-\u001f]/g, "") // caracteres de control
    .replace(/\s*[\/\\:]\s*/g, (m) => (m.includes(":") ? " - " : "-")) // "AC/DC" → "AC-DC", "a: b" → "a - b"
    .replace(/[<>"|?*]/g, "") // prohibidos en FAT32
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_NAME_LENGTH)
    .replace(/[-.\s]+$/, ""); // sin guion colgando; FAT32 no admite punto o espacio al final
  return name || "sin título";
}

// Nombre de cada archivo: "mezcal.mp3", sin número delante. El orden lo dan la posición en que se graban, la etiqueta
// de pista y el .m3u8.
// Dos canciones con el mismo título se pisarían: la segunda lleva también el artista y, si hace falta, un "(2)".
// FAT32 y macOS no distinguen mayúsculas, así que "Hola" y "HOLA" también chocan.
export function trackFileNames(tracks: { title: string; artist: string }[], format: ExportFormat): string[] {
  const used = new Set<string>();
  return tracks.map(({ title, artist }) => {
    const base = safeFileName(title);
    const full = artist ? safeFileName(`${title} - ${artist}`) : base;
    let name = base;
    const taken = () => used.has(name.normalize("NFC").toLowerCase());
    if (taken()) name = full;
    for (let n = 2; taken(); n++) name = `${full} (${n})`;
    used.add(name.normalize("NFC").toLowerCase());
    return `${name}.${format}`;
  });
}

// Segunda pasada de loudnorm: con las mediciones de la descarga aplica una ganancia uniforme
// (linear=true) para dejar la canción en −14 LUFS sin pasar de −1 dB de pico.
export function loudnormFilter(m: Loudness): string {
  // Si el objetivo de rango es menor que el de la canción, ffmpeg abandona el modo lineal
  // y comprime la dinámica. Usar el mayor de los dos lo evita.
  const lra = Math.max(TARGET.LRA, m.range);
  return [
    `loudnorm=I=${TARGET.I}`,
    `TP=${TARGET.TP}`,
    `LRA=${lra}`,
    `measured_I=${m.integrated}`,
    `measured_TP=${m.truePeak}`,
    `measured_LRA=${m.range}`,
    `measured_thresh=${m.threshold}`,
    `offset=${m.offset}`,
    "linear=true",
  ].join(":");
}

export function estimateBytes(durationSeconds: number, format: ExportFormat): number {
  return (durationSeconds * AVERAGE_BITRATE[format]) / 8;
}
