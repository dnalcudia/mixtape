"use client";
// Muestra la cola de descargas en vivo.
// No recibe datos de otros componentes: se suscribe directamente al servidor por SSE.

import { useEffect, useState } from "react";
import type { JobStatus, QueueJob } from "@/lib/types";
import Link from "next/link";

const STATUS_LABEL: Record<JobStatus, string> = {
  queued: "en cola",
  downloading: "descargando",
  measuring: "midiendo volumen",
  done: "lista",
  skipped: "ya estaba",
  error: "error",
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

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between text-neutral-500">
        <span>
          descargas{" "}
          <span className="tabular-nums">
            {finished}/{jobs.length}
          </span>
        </span>
        {finished > 0 && (
          <button onClick={() => fetch("/api/queue", { method: "DELETE" })} className="hover:text-neutral-300">
            limpiar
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
                {job.status === "downloading" ? `${Math.round(job.progress)}%` : STATUS_LABEL[job.status]}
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

// Mensaje de error de una descarga. Si menciona "herramientas", esa palabra lleva a la pantalla.
export function ErrorDetail({ message }: { message: string }) {
  const [before, after] = message.split("herramientas");
  return (
    <span className="basis-full text-xs text-red-400/80">
      {after === undefined ? (
        message
      ) : (
        <>
          {before}
          <Link href="/tools" className="underline decoration-red-400/40 underline-offset-2 hover:text-red-300">
            herramientas
          </Link>
          {after}
        </>
      )}
    </span>
  );
}
