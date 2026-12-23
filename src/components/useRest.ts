"use client";
// Modo reposo: true cuando pasan unos segundos sin tocar nada. Cualquier gesto (o un cambio de "key") lo termina.
import { useEffect, useState } from "react";

const DELAY = 4000;

export function useRest(enabled: boolean, key: string): boolean {
  // Se guarda para qué "key" se entró en reposo: si cambia, deja de valer sin tener que borrarlo
  const [restingFor, setRestingFor] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout>;
    let at = "";
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setRestingFor(key), DELAY);
    };
    const wake = () => {
      setRestingFor(null);
      wait();
    };
    const onMove = (e: PointerEvent) => {
      // Al cambiar la página bajo el puntero, el navegador manda movimientos sin que el ratón se mueva: no cuentan
      const now = `${e.screenX},${e.screenY}`;
      const still = at === "" || at === now;
      at = now;
      // Con un botón pulsado (arrastrando el progreso) no hay reposo aunque la mano esté quieta
      if (e.buttons) clearTimeout(timer);
      else if (!still) wake();
    };
    const onDown = () => {
      setRestingFor(null);
      clearTimeout(timer);
    };
    wait();
    const stop = new AbortController();
    const { signal } = stop;
    window.addEventListener("pointermove", onMove, { signal });
    window.addEventListener("pointerdown", onDown, { signal });
    for (const type of ["pointerup", "pointercancel", "keydown", "wheel", "resize"])
      window.addEventListener(type, wake, { signal });
    return () => {
      stop.abort();
      clearTimeout(timer);
      setRestingFor(null);
    };
  }, [enabled, key]);

  return enabled && restingFor === key;
}
