"use client";
// Hook: la cola de descargas en vivo. Lo usan la lista de descargas y la vista previa
// (para mostrar en cada resultado si está en cola, descargando o lista).
//
// Un hook es una función que empieza por "use" y guarda estado de React; cada componente que lo llama tiene
// su propia conexión SSE (EventSource), que se cierra sola al salir de la pantalla.
import { useEffect, useState } from "react";
import type { QueueJob } from "@/lib/types";

export function useQueueJobs(): QueueJob[] {
  const [jobs, setJobs] = useState<QueueJob[]>([]);
  useEffect(() => {
    const source = new EventSource("/api/queue/events");
    source.onmessage = (event) => setJobs(JSON.parse(event.data));
    return () => source.close();
  }, []); // [] = solo al montar
  return jobs;
}
