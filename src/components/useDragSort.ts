"use client";
// Arrastrar filas para ordenarlas, con el ratón o el dedo (Pointer Events) y con las flechas del teclado.
//
// Mientras se arrastra no cambia ningún dato: las filas solo se desplazan con `transform`, directamente en la página y
// sin pasar por React (con 160 filas, repintar la lista en cada movimiento iría a tirones). Al soltar se quitan los
// desplazamientos y se avisa con onMove(desde, hasta), que ya pinta la lista en el orden nuevo.
import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { dropIndex } from "@/lib/reorder";

const EDGE = 100; // a esta distancia (px) del borde de la ventana, la página se desplaza sola
const MAX_SCROLL = 18; // px por fotograma, pegado al borde

export function useDragSort(onMove: (from: number, to: number) => void) {
  const listRef = useRef<HTMLUListElement>(null);
  const cancelRef = useRef<(() => void) | null>(null);
  useEffect(() => () => cancelRef.current?.(), []); // al salir de la pantalla a mitad de un arrastre

  function onPointerDown(e: React.PointerEvent<HTMLElement>, from: number) {
    const list = listRef.current;
    // Ctrl+clic en el Mac abre el menú contextual, que se queda con el "soltar": no es un arrastre
    if (e.button !== 0 || e.ctrlKey || !e.isPrimary || !list) return;
    cancelRef.current?.(); // nunca dos arrastres a la vez
    e.preventDefault(); // sin seleccionar texto
    const handle: HTMLElement = e.currentTarget;
    (document.activeElement as HTMLElement | null)?.blur(); // si se estaba editando un título, se guarda
    const { pointerId } = e;
    handle.setPointerCapture(pointerId); // los movimientos siguen llegando aunque el puntero salga de la ventana

    const rows = [...list.children] as HTMLElement[];
    const row = rows[from];
    // Medidas al empezar, desde el principio de la lista: valen aunque la página se desplace o algo de arriba cambie de alto
    const listTop = () => list.getBoundingClientRect().top;
    const top = listTop();
    const boxes = rows.map((el) => el.getBoundingClientRect());
    const centers = boxes.map((box) => box.top + box.height / 2 - top);
    const height = boxes[from].height;
    const startY = e.clientY - top;
    let clientY = e.clientY;
    let to = from;
    let frame = 0;
    list.dataset.dragging = "";
    row.dataset.dragged = "";

    function update() {
      const wanted = centers[from] + clientY - listTop() - startY;
      const y = Math.min(Math.max(wanted, centers[0]), centers[centers.length - 1]); // no se sale de la lista
      row.style.transform = `translateY(${y - centers[from]}px)`;
      const target = dropIndex(centers, from, y);
      if (target === to) return;
      to = target;
      rows.forEach((el, i) => {
        if (i === from) return;
        const shift = i > from && i <= to ? -height : i < from && i >= to ? height : 0; // hueco para la arrastrada
        el.style.transform = shift ? `translateY(${shift}px)` : "";
      });
    }

    // ¿Siguen las filas donde se midieron? Si la lista cambió por debajo, las posiciones ya no valen
    const intact = () => list.children.length === rows.length && list.children[from] === row;

    // Un bucle por fotograma: así la página sigue desplazándose con el puntero quieto junto al borde
    function tick() {
      if (!intact()) return finish(false);
      const over = clientY < EDGE ? clientY - EDGE : Math.max(0, clientY - (window.innerHeight - EDGE));
      if (over) window.scrollBy({ top: Math.max(-1, Math.min(1, over / EDGE)) * MAX_SCROLL, behavior: "instant" });
      update();
      frame = requestAnimationFrame(tick);
    }

    function finish(commit: boolean) {
      cancelAnimationFrame(frame);
      stop.abort();
      cancelRef.current = null;
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
      const valid = commit && to !== from && intact();
      delete list!.dataset.dragging; // sin transición: el orden nuevo y quitar los desplazamientos van en el mismo fotograma
      delete row.dataset.dragged;
      if (valid) flushSync(() => onMove(from, to));
      rows.forEach((el) => (el.style.transform = ""));
    }

    const stop = new AbortController(); // quita todos los "listeners" de una vez
    const { signal } = stop;
    // Se escucha en window y no en el asa: si el navegador le quita la captura del puntero, el asa deja de recibir eventos
    // y la fila se quedaría pegada para siempre.
    window.addEventListener(
      "pointermove",
      (ev) => {
        if (ev.pointerId !== pointerId) return;
        // Se mueve sin ningún botón pulsado: ya se soltó y no nos llegó el aviso. Se deja donde estaba.
        if (ev.buttons === 0) return finish(true);
        clientY = ev.clientY;
      },
      { signal },
    );
    window.addEventListener("pointerup", (ev) => ev.pointerId === pointerId && finish(true), { signal });
    window.addEventListener("pointercancel", (ev) => ev.pointerId === pointerId && finish(false), { signal });
    window.addEventListener("contextmenu", () => finish(false), { signal });
    window.addEventListener("blur", () => finish(false), { signal }); // cambiaste de ventana o de aplicación
    window.addEventListener(
      "keydown",
      (ev) => {
        if (ev.key !== "Escape") return;
        ev.stopPropagation(); // que Escape no suelte además la selección
        finish(false);
      },
      { signal, capture: true },
    );
    cancelRef.current = () => finish(false);
    frame = requestAnimationFrame(tick);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLElement>, from: number) {
    const step = e.shiftKey ? 0 : e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0; // Mayús+flecha es el volumen
    if (!step) return;
    e.preventDefault(); // sin desplazar la página
    const to = from + step;
    if (cancelRef.current || to < 0 || to >= (listRef.current?.children.length ?? 0)) return;
    const handle = e.currentTarget;
    flushSync(() => onMove(from, to));
    handle.focus({ preventScroll: true }); // al cambiar de sitio en la página, la fila pierde el foco
    handle.scrollIntoView({ block: "nearest" });
  }

  return { listRef, onPointerDown, onKeyDown };
}
