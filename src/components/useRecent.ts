"use client";
// Últimas búsquedas, en localStorage (no salen de este navegador). Las enseña el buscador cuando está vacío.
import { useMemo, useSyncExternalStore } from "react";

const KEY = "mixtape:recent";
const MAX = 6;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Lo guardado puede ser cualquier cosa: solo valen textos
function parse(saved: string | null): string[] {
  try {
    const list: unknown = JSON.parse(saved ?? "[]");
    return Array.isArray(list) ? list.filter((item): item is string => typeof item === "string").slice(0, MAX) : [];
  } catch {
    return [];
  }
}

function save(list: string[]) {
  localStorage.setItem(KEY, JSON.stringify(list));
  listeners.forEach((listener) => listener());
}

export function rememberSearch(query: string) {
  const others = parse(localStorage.getItem(KEY)).filter((item) => item.toLowerCase() !== query.toLowerCase());
  save([query, ...others].slice(0, MAX));
}

export const forgetSearches = () => save([]);

// null = aún no se sabe (el servidor no ve localStorage): así no asoma un instante la ayuda de la primera vez
export function useRecent(): string[] | null {
  const saved = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(KEY),
    () => undefined,
  );
  return useMemo(() => (saved === undefined ? null : parse(saved)), [saved]);
}
