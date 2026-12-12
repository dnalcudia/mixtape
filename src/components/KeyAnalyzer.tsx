"use client";
// "119 sin tonalidad · analizar →": analiza con Essentia las canciones que aún no tienen tonalidad.
// Si no queda ninguna, dice "todas las canciones tienen tonalidad" y el botón queda desactivado.
//
// El navegador reparte el trabajo: 3 "trabajadores" van sacando canciones de una misma lista y piden
// al servidor que las analice (cada análisis es un proceso de Python de ~4 s). Con 3 a la vez se
// aprovechan los núcleos del Mac sin ahogarlo. Al salir de la página se cancela (AbortController);
// lo ya analizado queda guardado y al volver solo faltan las demás.

import { useEffect, useRef, useState } from "react";
import type { AnalyzeResult } from "@/app/api/tracks/[id]/analyze/route";
import { useRuby, useT } from "@/i18n/I18nProvider";
import { translateError } from "@/i18n/dictionaries";

const WORKERS = 3;

type Pending = { id: string; title: string };

type Props = {
  pending: Pending[]; // sin analizar, en el orden en que se verán
  onResult: (id: string, result: AnalyzeResult) => void;
  onFinish: () => void;
};

type State =
  | { phase: "idle"; failed: number; error: string | null }
  | { phase: "running"; done: number; total: number; title: string; failed: number };

export default function KeyAnalyzer({ pending, onResult, onFinish }: Props) {
  const t = useT();
  const r = useRuby();
  const [state, setState] = useState<State>({ phase: "idle", failed: 0, error: null });
  const abortRef = useRef<AbortController | null>(null);

  // Al desmontar (salir de la biblioteca), se para
  useEffect(() => () => abortRef.current?.abort(), []);

  async function start() {
    const controller = new AbortController();
    abortRef.current = controller;
    const queue = [...pending];
    const total = queue.length;
    let done = 0;
    let failed = 0;
    let error: string | null = null;
    setState({ phase: "running", done, total, title: queue[0]?.title ?? "", failed });

    async function worker() {
      while (queue.length && !controller.signal.aborted) {
        const track = queue.shift()!;
        setState((s) => (s.phase === "running" ? { ...s, title: track.title } : s));
        try {
          const response = await fetch(`/api/tracks/${track.id}/analyze`, {
            method: "POST",
            signal: controller.signal,
          });
          const data = await response.json();
          if (response.ok) onResult(track.id, data as AnalyzeResult);
          else if (response.status === 503) {
            // Falta Essentia: no tiene sentido seguir con las demás
            error = data.error;
            controller.abort();
          } else failed++;
        } catch {
          if (!controller.signal.aborted) failed++;
        }
        done++;
        setState((s) => (s.phase === "running" ? { ...s, done, failed } : s));
      }
    }

    await Promise.all(Array.from({ length: Math.min(WORKERS, total) }, worker));
    setState({ phase: "idle", failed, error });
    onFinish();
  }

  if (state.phase === "running") {
    return (
      <div className="flex flex-col gap-2 text-neutral-500">
        <div className="flex items-baseline gap-4">
          <span className="min-w-0 flex-1 truncate tabular-nums">
            {r(t.keys.analyzing(state.done, state.total, state.title))}
          </span>
          <button onClick={() => abortRef.current?.abort()} className="text-neutral-600 hover:text-neutral-300">
            {r(t.keys.stop)}
          </button>
        </div>
        <span className="h-px bg-neutral-800">
          <span
            className="block h-px bg-neutral-300 transition-all"
            style={{ width: `${(state.done / state.total) * 100}%` }}
          />
        </span>
      </div>
    );
  }

  if (state.error) return <p className="text-red-400">{translateError(t, state.error)}</p>;

  // Siempre a la vista: sin nada pendiente, el botón queda desactivado y la línea dice por qué
  return (
    <p className="text-neutral-600">
      {r(pending.length > 0 ? t.keys.pending(pending.length) : t.keys.allDone)}
      {state.failed > 0 && r(t.keys.failed(state.failed))} ·{" "}
      <button
        onClick={start}
        disabled={pending.length === 0}
        className="text-neutral-300 hover:text-white disabled:cursor-default disabled:text-neutral-700"
      >
        {r(t.keys.analyze)}
      </button>
    </p>
  );
}
