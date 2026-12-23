"use client";
// Orden elegido en la biblioteca ("title:asc"…), recordado en localStorage. Lo usan la biblioteca (lo muestra y lo cambia)
// y exportar (graba en ese mismo orden). El servidor no lo conoce: pinta el orden por defecto y el navegador aplica
// el guardado.
import { useSyncExternalStore } from "react";
import { parseSort, type Sort } from "@/lib/sortTracks";

const SORT_KEY = "mixtape:sort";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function saveSort({ key, direction }: Sort) {
  localStorage.setItem(SORT_KEY, `${key}:${direction}`);
  listeners.forEach((listener) => listener());
}

export function useSort(): Sort {
  // Se guarda el texto (un valor simple que no cambia entre lecturas) y se interpreta aquí
  return parseSort(
    useSyncExternalStore(
      subscribe,
      () => localStorage.getItem(SORT_KEY),
      () => null,
    ),
  );
}
