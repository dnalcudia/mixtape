"use client";
// Muestra la cola de descargas en vivo.
// No recibe datos de otros componentes: se suscribe directamente al servidor por SSE (useQueueJobs).

import { useQueueJobs } from "./useQueueJobs";
import Link from "next/link";
import { useRuby, useT } from "@/i18n/I18nProvider";
import { translateError } from "@/i18n/dictionaries";

export default function DownloadQueue() {
  const jobs = useQueueJobs(); // conexión SSE con el servidor (ver useQueueJobs.ts)
  const t = useT();
  const r = useRuby();

  if (jobs.length === 0) return null;

  const finished = jobs.filter((j) => ["done", "skipped", "error"].includes(j.status)).length;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between text-neutral-500">
        <span>
          {r(t.download.downloads)}{" "}
          <span className="tabular-nums">
            {finished}/{jobs.length}
          </span>
        </span>
        {finished > 0 && (
          <button onClick={() => fetch("/api/queue", { method: "DELETE" }).catch(() => {})} className="hover:text-neutral-300">
            {r(t.download.clear)}
          </button>
        )}
      </div>

      <ul className="flex flex-col">
        {jobs.map((job) => {
          const active = job.status === "downloading" || job.status === "measuring";
          return (
            <li
              key={job.id}
              className="relative flex flex-wrap items-baseline justify-between gap-x-4 border-t border-neutral-900 py-2.5"
            >
              <span className={`truncate ${job.status === "queued" ? "text-neutral-500" : "text-neutral-200"}`}>
                {job.title}
                <span className="text-neutral-600"> · {job.artist}</span>
              </span>
              <span className={`shrink-0 tabular-nums ${job.status === "error" ? "text-red-400" : "text-neutral-500"}`}>
                {r(job.status === "downloading" ? `${Math.round(job.progress)}%` : t.status[job.status])}
              </span>
              {/* Error: la frase completa debajo, con enlace a herramientas si hace falta actualizar o instalar */}
              {job.status === "error" && job.error && <ErrorDetail message={job.error} />}
              {/* Línea de progreso de 1 px sobre el separador */}
              {active && (
                <span
                  className="absolute top-[-1px] left-0 h-px bg-neutral-300 transition-all"
                  style={{ width: `${job.progress}%` }}
                />
              )}
            </li>
          );
        })}
      </ul>
    </section>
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
