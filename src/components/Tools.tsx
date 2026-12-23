"use client";
// Pantalla de herramientas: ver versiones de yt-dlp y ffmpeg, e instalarlas o actualizarlas
// con un clic (vía Homebrew). Mientras trabaja, se ve la salida del comando en directo.

import { useEffect, useRef, useState } from "react";
import type { ToolAction, ToolId, ToolsReport } from "@/lib/tools";
import { useRuby, useT } from "@/i18n/I18nProvider";
import { translateError } from "@/i18n/dictionaries";

export default function Tools() {
  const t = useT();
  const r = useRuby();
  const [report, setReport] = useState<ToolsReport | null>(null);
  const [running, setRunning] = useState<ToolId | null>(null);
  const [log, setLog] = useState("");
  const [down, setDown] = useState(false); // el servidor de mixtape no responde
  const logRef = useRef<HTMLPreElement>(null);

  async function refresh() {
    try {
      const response = await fetch("/api/tools", { cache: "no-store" });
      setReport(await response.json());
    } catch {
      setDown(true);
    }
  }

  useEffect(() => {
    // Primera carga: se pide el estado al servidor (no se puede leer antes de montar)
    fetch("/api/tools", { cache: "no-store" })
      .then((r) => r.json())
      .then(setReport)
      .catch(() => setDown(true));
  }, []);

  // El registro baja solo hasta la última línea
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [log]);

  // La respuesta llega a trozos (streaming): se lee con un "reader" y se va añadiendo al registro
  async function runAction(tool: ToolId, action: ToolAction) {
    setRunning(tool);
    setLog("");
    try {
      const response = await fetch("/api/tools", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool, action }),
      });
      if (!response.ok || !response.body) {
        const { error } = await response.json().catch(() => ({ error: t.tools.couldNotStart }));
        setLog(`✗ ${translateError(t, error)}`);
        return;
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        setLog((previous) => previous + decoder.decode(value, { stream: true }));
      }
    } catch {
      setLog((previous) => previous + `\n✗ ${t.tools.connectionLost}`);
    } finally {
      setRunning(null);
      refresh();
    }
  }

  if (down) return <p className="text-red-400">{r(translateError(t, "serverDown"))}</p>;
  if (!report) return <p className="text-neutral-600">{r(t.tools.checking)}</p>;

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-2">
        <h1 className="text-base text-neutral-100">{r(t.tools.title)}</h1>
        <p className="text-neutral-500">{r(t.tools.intro)}</p>
      </div>

      <ul className="flex flex-col">
        {report.tools.map((tool) => {
          const action: ToolAction = tool.installed ? "update" : "install";
          const canRun = tool.manager === "brew" ? report.brew !== null : tool.manager === "self" && tool.installed;
          return (
            <li key={tool.id} className="flex items-baseline gap-4 border-t border-neutral-900 py-3">
              <span className="w-16 text-neutral-100">{tool.id}</span>
              <span className="min-w-0 flex-1 truncate text-neutral-600">{r(t.tools.purpose[tool.id])}</span>
              <span className={`tabular-nums ${tool.installed ? "text-neutral-400" : "text-red-400"}`}>
                {tool.installed ? tool.version : r(t.tools.notInstalled)}
              </span>
              {canRun ? (
                <button
                  onClick={() => runAction(tool.id, action)}
                  disabled={running !== null}
                  className="w-20 text-right text-neutral-300 hover:text-white disabled:text-neutral-700"
                >
                  {r(running === tool.id ? "…" : tool.installed ? t.tools.update : t.tools.install)}
                </button>
              ) : (
                <span
                  className="w-20 text-right text-neutral-600"
                  title={t.tools.manualHint}
                >
                  {r(t.tools.manual)}
                </span>
              )}
            </li>
          );
        })}
      </ul>

      {!report.brew && (
        <div className="flex flex-col gap-2 text-neutral-500">
          <p>{r(t.tools.brewNeeded)}</p>
          <code className="block overflow-x-auto rounded-lg bg-neutral-900 px-3 py-2 text-xs text-neutral-300">
            /bin/bash -c &quot;$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)&quot;
          </code>
          <p>{r(t.tools.comeBack)}</p>
        </div>
      )}

      {log && (
        <pre
          ref={logRef}
          className="max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-neutral-950 p-4 font-mono text-xs leading-relaxed text-neutral-500 ring-1 ring-neutral-900"
        >
          {log}
        </pre>
      )}
    </div>
  );
}
