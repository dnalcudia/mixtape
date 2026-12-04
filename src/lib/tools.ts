// Este archivo solo se ejecuta en el servidor (Node.js).
// Usa `child_process`, que no existe en el navegador.
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type Tool = {
  name: string;
  version: string | null; // null = no está instalada
};

// Ejecuta un comando y devuelve la primera línea de lo que imprime.
async function firstLine(command: string, args: string[]): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync(command, args);
    return stdout.split("\n")[0].trim();
  } catch {
    return null;
  }
}

// Comprueba que yt-dlp y ffmpeg estén instalados y devuelve sus versiones.
export async function checkTools(): Promise<Tool[]> {
  const [ytdlp, ffmpeg] = await Promise.all([
    firstLine("yt-dlp", ["--version"]),
    firstLine("ffmpeg", ["-version"]),
  ]);

  return [
    { name: "yt-dlp", version: ytdlp },
    // "ffmpeg version 9.1 Copyright..." → "9.1"
    { name: "ffmpeg", version: ffmpeg?.split(" ")[2] ?? null },
  ];
}
