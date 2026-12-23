"use client";
// Cuando termina una descarga, vuelve a pedir al servidor los datos de la página: la canción nueva aparece sola en la
// biblioteca y en exportar. Va en el layout, así funciona en cualquier pantalla. No dibuja nada.
//
// router.refresh() trae los datos nuevos sin recargar: no se pierde la búsqueda, lo elegido ni lo que suena.

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useQueueJobs } from "./useQueueJobs";

export default function LibraryRefresh() {
  const router = useRouter();
  const jobs = useQueueJobs();
  const seenRef = useRef(new Set<string>()); // terminadas de las que ya se avisó

  useEffect(() => {
    const done = jobs.filter((job) => job.status === "done").map((job) => job.id);
    const isNew = done.some((id) => !seenRef.current.has(id));
    // Solo las que siguen en la lista: si una se borra y se vuelve a descargar, cuenta como nueva
    seenRef.current = new Set(done);
    if (isNew) router.refresh();
  }, [jobs, router]);

  return null;
}
