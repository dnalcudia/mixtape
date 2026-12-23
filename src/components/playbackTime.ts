"use client";
// Segundo por el que va la canción que suena.
//
// Cambia cuatro veces por segundo. Si fuera estado de <PlayerProvider>, cada cambio repintaría también todo lo que usa
// el reproductor (la biblioteca entera, con cientos de filas). Aquí vive fuera de React, y solo se repinta quien lo lee:
// la línea de progreso y el reloj.
import { useSyncExternalStore } from "react";

let time = 0;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setPlaybackTime(seconds: number) {
  if (seconds === time) return;
  time = seconds;
  listeners.forEach((listener) => listener());
}

export function usePlaybackTime(): number {
  return useSyncExternalStore(
    subscribe,
    () => time,
    () => 0,
  );
}

// En segundos enteros: quien pinta "1:32" solo se repinta cuando cambia lo que se ve
export function usePlaybackSecond(): number {
  return useSyncExternalStore(
    subscribe,
    () => Math.floor(time),
    () => 0,
  );
}
