"use client";
// Las descargas, a la vista en toda la app: "· 2" junto a "descargar" en la navegación, y al pulsarlo, la lista con
// cancelar y reintentar. Se suscribe directamente al servidor por SSE (useQueueJobs).

import Link from "next/link";
import { translateError } from "@/i18n/dictionaries";
import { useRuby, useT } from "@/i18n/I18nProvider";
import Menu from "./Menu";
import { useQueueJobs } from "./useQueueJobs";

const send = (url: string, init: RequestInit) => fetch(url, init).catch(() => {}); // la respuesta llega por SSE
export const cancelDownload = (id: string) => send(`/api/queue?id=${encodeURIComponent(id)}`, { method: "DELETE" });
export const retryDownload = (id: string) =>
  send("/api/queue", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ retry: id }),
  });

export default function DownloadQueue() {
  const jobs = useQueueJobs();
  const t = useT();
  const r = useRuby();
  if (jobs.length === 0) return null;

  const left = jobs.filter((j) => ["queued", "downloading", "measuring"].includes(j.status)).length;
  const failed = jobs.filter((j) => j.status === "error").length;

  return (
    <Menu
      label={failed > 0 && left === 0 ? t.download.failedCount(failed) : t.download.downloadingLeft(left)}
      trigger={
        <span className={`animate-fade tabular-nums ${failed > 0 ? "text-red-400" : ""}`}>{left > 0 ? left : failed > 0 ? "!" : "✓"}</span>
      }
      className="-mx-1 px-1 text-neutral-400 hover:text-white"
      panelClassName="w-80 max-sm:fixed max-sm:inset-x-6 max-sm:top-auto max-sm:mt-6 max-sm:w-auto"
    >
      {() => (
        <div className="flex max-h-[60vh] flex-col overflow-y-auto overscroll-contain">
          <div className="flex items-baseline justify-between px-3 py-1.5 text-neutral-500">
            <span>
              {r(t.download.downloads)}{" "}
              <span className="tabular-nums">
                {jobs.length - left}/{jobs.length}
              </span>
            </span>
            {left < jobs.length && (
              <button onClick={() => send("/api/queue", { method: "DELETE" })} className="hover:text-white">
                {r(t.download.clear)}
              </button>
            )}
          </div>
          <ul className="flex flex-col">
            {jobs.map((job) => {
              const active = ["queued", "downloading", "measuring"].includes(job.status);
              return (
                <li key={job.id} className="relative flex flex-wrap items-center gap-x-3 px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate ${job.status === "queued" ? "text-neutral-500" : "text-neutral-200"}`}>{job.title}</span>
                    <span className="block truncate text-xs text-neutral-600">{job.artist}</span>
                  </span>
                  {job.status === "error" ? (
                    <button onClick={() => retryDownload(job.id)} className="shrink-0 text-neutral-300 hover:text-white">
                      {r(t.download.retry)}
                    </button>
                  ) : (
                    <span className="shrink-0 text-xs tabular-nums text-neutral-500">
                      {r(job.status === "downloading" ? `${Math.round(job.progress)}%` : t.status[job.status])}
                    </span>
                  )}
                  {active && (
                    <button
                      onClick={() => cancelDownload(job.id)}
                      className="-mr-1 shrink-0 px-1 text-base leading-none text-neutral-600 hover:text-white"
                      aria-label={t.download.cancel(job.title)}
                      title={t.download.cancel(job.title)}
                    >
                      ×
                    </button>
                  )}
                  {/* La frase completa debajo, con enlace a herramientas si hace falta actualizar o instalar */}
                  {job.status === "error" && job.error && <ErrorDetail message={job.error} />}
                  {(job.status === "downloading" || job.status === "measuring") && (
                    <span
                      className="absolute bottom-0 left-3 h-px max-w-[calc(100%-1.5rem)] bg-neutral-300 transition-all duration-300"
                      style={{ width: `${job.progress}%` }}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Menu>
  );
}

// Mensaje de error. Llega como código ("rateLimited"…) y se traduce; si la frase lleva %tools%,
// en su lugar va un enlace a la pantalla de herramientas.
export function ErrorDetail({ message }: { message: string }) {
  const t = useT();
  const r = useRuby();
  const text = translateError(t, message);
  const [before, after] = text.split("%tools%");
  return (
    <span className="basis-full text-xs text-red-400/80">
      {after === undefined ? (
        r(text)
      ) : (
        <>
          {r(before)}
          <Link href="/tools" className="underline decoration-red-400/40 underline-offset-2 hover:text-red-300">
            {r(t.common.tools)}
          </Link>
          {r(after)}
        </>
      )}
    </span>
  );
}
