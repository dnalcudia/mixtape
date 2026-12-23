"use client";
// Hook: la cola de descargas en vivo. Lo usan la lista de descargas y la vista previa
// (para mostrar en cada resultado si está en cola, descargando o lista).
//
// Todos comparten UNA conexión SSE (EventSource) por pestaña, y solo mientras la pestaña está a la vista.
// Es importante: con HTTP/1.1 el navegador permite 6 conexiones a la vez por sitio, sumando todas las pestañas,
// y una conexión SSE ocupa la suya mientras siga abierta. Con dos por pestaña, la cuarta pestaña ya no cargaba.
import { useSyncExternalStore } from "react";
import type { QueueJob } from "@/lib/types";

const EMPTY: QueueJob[] = []; // siempre el mismo array: useSyncExternalStore compara por identidad
let jobs = EMPTY;
let source: EventSource | null = null;
const listeners = new Set<() => void>();

// Abre o cierra la conexión según haga falta: alguien escuchando y la pestaña a la vista.
// Al volver a la pestaña no se pierde nada: el servidor manda la cola entera en cuanto se conecta.
function sync() {
  const needed = listeners.size > 0 && document.visibilityState === "visible";
  if (needed && !source) {
    source = new EventSource("/api/queue/events");
    source.onmessage = (event) => {
      jobs = JSON.parse(event.data);
      listeners.forEach((listener) => listener());
    };
  } else if (!needed && source) {
    source.close();
    source = null;
  }
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) document.addEventListener("visibilitychange", sync);
  listeners.add(listener);
  sync();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) document.removeEventListener("visibilitychange", sync);
    sync();
  };
}

export function useQueueJobs(): QueueJob[] {
  return useSyncExternalStore(
    subscribe,
    () => jobs, // en el navegador
    () => EMPTY, // en el servidor
  );
}
