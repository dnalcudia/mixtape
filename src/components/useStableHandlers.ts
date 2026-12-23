"use client";
// Funciones que no cambian entre renderizados, pero que siempre ejecutan su versión más reciente.
//
// Un componente con memo() solo se repinta si cambian sus props, y una función creada en cada render es "otra" cada vez:
// la fila se repintaría igual. Con esto recibe siempre la misma función, que por dentro llama a la última.
// Solo para eventos (clics, teclas…): no se pueden llamar mientras se pinta.
import { useLayoutEffect, useState } from "react";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Handlers = Record<string, (...args: any[]) => unknown>;

export function useStableHandlers<T extends Handlers>(handlers: T): T {
  // useState con función: se crea una sola vez, al montar el componente
  const [{ stable, update }] = useState(() => {
    let latest = handlers;
    const entries = Object.keys(handlers).map((name) => [name, (...args: unknown[]) => latest[name](...args)]);
    return {
      stable: Object.fromEntries(entries) as T,
      update: (next: T) => {
        latest = next;
      },
    };
  });
  useLayoutEffect(() => update(handlers));
  return stable;
}
