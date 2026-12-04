// Este archivo solo se ejecuta en el servidor (Node.js).
// Usa `child_process`, que no existe en el navegador.
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type Herramienta = {
  nombre: string;
  version: string | null; // null = no está instalada
};

// Ejecuta un comando y devuelve la primera línea de lo que imprime.
async function primeraLinea(comando: string, args: string[]): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync(comando, args);
    return stdout.split("\n")[0].trim();
  } catch {
    return null;
  }
}

// Comprueba que yt-dlp y ffmpeg estén instalados y devuelve sus versiones.
export async function comprobarHerramientas(): Promise<Herramienta[]> {
  const [ytdlp, ffmpeg] = await Promise.all([
    primeraLinea("yt-dlp", ["--version"]),
    primeraLinea("ffmpeg", ["-version"]),
  ]);

  return [
    { nombre: "yt-dlp", version: ytdlp },
    // "ffmpeg version 9.1 Copyright..." → "9.1"
    { nombre: "ffmpeg", version: ffmpeg?.split(" ")[2] ?? null },
  ];
}
