"use client";
// Muestra la cola de descargas en vivo.
// No recibe datos de otros componentes: se suscribe directamente al servidor por SSE.

import { useEffect, useState } from "react";
import type { JobStatus, QueueJob } from "@/lib/types";

const STATUS_LABEL: Record<JobStatus, string> = {
  queued: "En cola",
  downloading: "Descargando",
  measuring: "Midiendo volumen",
  done: "Lista",
  skipped: "Ya estaba",
  error: "Error",
};

const STATUS_COLOR: Record<JobStatus, string> = {
  queued: "text-neutral-400",
  downloading: "text-blue-600",
  measuring: "text-blue-600",
  done: "text-green-600",
  skipped: "text-neutral-500",
  error: "text-red-600",
};

export default function DownloadQueue() {
  const [jobs, setJobs] = useState<QueueJob[]>([]);

  // useEffect: código que se ejecuta después de pintar el componente, en el navegador.
  // Aquí abrimos la conexión SSE y la cerramos al desmontar (la función que devuelve).
  useEffect(() => {
    const source = new EventSource("/api/queue/events");
    source.onmessage = (event) => setJobs(JSON.parse(event.data));
    return () => source.close();
  }, []); // [] = solo al montar

  if (jobs.length === 0) return null;

  const finished = jobs.filter((j) => ["done", "skipped", "error"].includes(j.status)).length;
  const active = jobs.filter((j) => j.status === "downloading" || j.status === "measuring");
  const pending = jobs.filter((j) => j.status === "queued").length;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between">
        <h2 className="text-lg font-semibold">Descargas</h2>
        <div className="flex items-center gap-4 text-sm text-neutral-500">
          <span>
            {finished} de {jobs.length}
            {active.length + pending > 0 && ` · ${active.length} en curso, ${pending} en cola`}
          </span>
          {finished > 0 && (
            <button
              onClick={() => fetch("/api/queue", { method: "DELETE" })}
              className="underline hover:text-neutral-800 dark:hover:text-neutral-200"
            >
              Limpiar terminadas
            </button>
          )}
        </div>
      </div>

      <ul className="flex flex-col divide-y divide-neutral-200 rounded-xl border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
        {jobs.map((job) => (
          <li key={job.id} className="flex flex-col gap-2 px-4 py-3">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="truncate font-medium">{job.title}</p>
                <p className="truncate text-sm text-neutral-500">{job.artist}</p>
              </div>
              <span className={`shrink-0 text-sm ${STATUS_COLOR[job.status]}`}>
                {STATUS_LABEL[job.status]}
                {job.status === "downloading" && ` ${Math.round(job.progress)} %`}
              </span>
            </div>
            {(job.status === "downloading" || job.status === "measuring") && (
              <div className="h-1.5 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
                <div
                  className={`h-full bg-blue-600 transition-all ${job.status === "measuring" ? "animate-pulse" : ""}`}
                  style={{ width: `${job.progress}%` }}
                />
              </div>
            )}
            {job.error && <p className="text-sm text-red-600">{job.error}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
