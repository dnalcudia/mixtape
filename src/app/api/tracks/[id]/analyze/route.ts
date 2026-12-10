// POST /api/tracks/<id>/analyze → analiza la tonalidad y el tempo de una canción y los guarda.
//
// Es una Route Handler y no una Server Action a propósito: Next ejecuta las Server Actions de una en una,
// y aquí el navegador lanza varias a la vez (de 3 en 3) para que la biblioteca entera tarde menos.
import path from "node:path";
import { getTrack, saveTrackKey } from "@/lib/db";
import { analyzeFile, AnalysisUnavailable } from "@/lib/analysis";
import { AUDIO_DIR } from "@/lib/paths";
import type { ApiError } from "@/lib/types";

const YOUTUBE_ID = /^[\w-]{11}$/;

export type AnalyzeResult = { key: string; strength: number; bpm: number };

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const track = YOUTUBE_ID.test(id) ? getTrack(id) : null;
  if (!track) return Response.json({ error: "Esa canción ya no está." } satisfies ApiError, { status: 404 });

  // Solo se analizan archivos de data/audio (la ruta sale de la base de datos, nunca del navegador)
  const file = path.resolve(track.filePath);
  if (path.dirname(file) !== AUDIO_DIR) {
    return Response.json({ error: "Archivo fuera de la biblioteca." } satisfies ApiError, { status: 400 });
  }

  try {
    const result = await analyzeFile(file);
    saveTrackKey(id, result.key, result.strength, result.bpm);
    return Response.json(result satisfies AnalyzeResult);
  } catch (err) {
    // 503 = "el servicio no está disponible": falta Essentia; el navegador deja de intentarlo con las demás
    const status = err instanceof AnalysisUnavailable ? 503 : 500;
    return Response.json({ error: (err as Error).message } satisfies ApiError, { status });
  }
}
