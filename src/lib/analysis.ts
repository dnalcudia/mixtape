// Análisis de tonalidad y tempo con Essentia (fase 14). Solo servidor.
//
// Essentia es una librería de Python, así que no se importa: se lanza scripts/analyze.py como un programa
// aparte (igual que yt-dlp o ffmpeg) y se lee el JSON que imprime. Se usa el Python del entorno del
// proyecto (.venv, creado con `npm run setup:analysis`); si no existe, el python3 del sistema.

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { toCamelot } from "./camelot";

const VENV_PYTHON = path.join(process.cwd(), ".venv", "bin", "python");
const SCRIPT = path.join(process.cwd(), "scripts", "analyze.py");

export type KeyAnalysis = { key: string; strength: number; bpm: number }; // key = código Camelot

// Error con un mensaje para la persona: "falta Essentia" se distingue de "esta canción falló"
export class AnalysisUnavailable extends Error {}

export async function analyzeFile(filePath: string): Promise<KeyAnalysis> {
  const python = existsSync(VENV_PYTHON) ? VENV_PYTHON : "python3";

  const { code, stdout, stderr } = await new Promise<{ code: number | null; stdout: string; stderr: string }>(
    (resolve, reject) => {
      // Argumentos en una lista, sin shell: la ruta nunca se interpreta como comando.
      // timeout: una canción rara (o un directo de 3 horas) no deja el proceso colgado para siempre.
      const child = spawn(python, [SCRIPT, filePath], { timeout: 120_000 });
      let out = "";
      let err = "";
      child.stdout.on("data", (c: Buffer) => (out += c.toString()));
      child.stderr.on("data", (c: Buffer) => (err += c.toString()));
      child.on("error", reject);
      child.on("close", (exitCode) => resolve({ code: exitCode, stdout: out, stderr: err }));
    },
  ).catch(() => {
    throw new AnalysisUnavailable("No se encontró Python. Instala el análisis con: npm run setup:analysis");
  });

  if (/No module named ['"]?essentia/.test(stderr)) {
    throw new AnalysisUnavailable("Falta Essentia. Instálalo con: npm run setup:analysis");
  }
  if (code !== 0) throw new Error(stderr.trim().split("\n").pop() || "El análisis falló");

  // Validar lo que devuelve el script antes de guardarlo
  const data = JSON.parse(stdout) as { key?: unknown; scale?: unknown; strength?: unknown; bpm?: unknown };
  const key = toCamelot(String(data.key), String(data.scale));
  const strength = Number(data.strength);
  const bpm = Number(data.bpm);
  if (!key || !(strength >= 0 && strength <= 1) || !(bpm > 0 && bpm < 400)) {
    throw new Error("El análisis devolvió datos raros");
  }
  return { key, strength, bpm };
}
