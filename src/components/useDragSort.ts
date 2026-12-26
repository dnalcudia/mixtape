"use client";
// Arrastrar filas para ordenarlas, con el ratón o el dedo (Pointer Events) y con las flechas del teclado.
//
// Mientras se arrastra no cambia ningún dato: las filas solo se desplazan con `transform`, directamente en la página y
// sin pasar por React (con 160 filas, repintar la lista en cada movimiento iría a tirones). Al soltar se quitan los
// desplazamientos y se avisa con onMove(desde, hasta), que ya pinta la lista en el orden nuevo.
import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { dropIndex } from "@/lib/reorder";

const EDGE = 100; // a esta distancia (px) del borde de la ventana (o del contenedor), la lista se desplaza sola
const SCROLLER = "[data-drag-scroll]"; // si la lista vive dentro de uno, se desplaza él y no la página
const MAX_SCROLL = 18; // px por fotograma, pegado al borde

// Animación "FLIP": se apunta dónde se ve cada fila (glide), se cambia la lista de golpe y, desde su sitio nuevo, cada una
// recorre la distancia que hay hasta donde se veía. Parece que se deslizan, pero la página ya está en su estado final.
const SETTLE = { duration: 380, easing: "cubic-bezier(0.3, 0.2, 0.1, 1)", id: "settle" }; // sale con calma y se posa despacio
const center = (el: HTMLElement) => {
  const box = el.getBoundingClientRect();
  return box.top + box.height / 2;
};
function glide(rows: HTMLElement[], moved: HTMLElement, change: () => void) {
  const before = rows.map(center);
  // La movida empieza con el aspecto que tiene ahora (levantada, si se estaba arrastrando) y termina como las demás
  const { scale, backgroundColor } = getComputedStyle(moved);
  stopGliding(rows);
  change();
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const after = rows.map(center); // todas las medidas antes de animar: mezclarlo obligaría a recalcular la página cada vez
  rows.forEach((el, i) => {
    const distance = before[i] - after[i];
    if (el === moved)
      el.animate(
        [
          { transform: `translateY(${distance}px)`, scale, backgroundColor, zIndex: 10 },
          { transform: "none", scale: 1, backgroundColor: "transparent", zIndex: 10 },
        ],
        SETTLE,
      );
    else if (Math.abs(distance) > 0.5)
      el.animate([{ transform: `translateY(${distance}px)` }, { transform: "none" }], SETTLE);
  });
}
function stopGliding(rows: HTMLElement[]) {
  for (const el of rows) for (const a of el.getAnimations()) if (a.id === SETTLE.id) a.cancel();
}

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
    stopGliding(rows); // si la anterior aún estaba llegando a su sitio, las medidas saldrían mal
    const scroller = list.closest<HTMLElement>(SCROLLER);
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
      const { top: start, bottom: end } = scroller?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight };
      const edge = Math.min(EDGE, (end - start) / 5); // en una lista baja, que quede sitio donde no se desplaza
      const over = clientY < start + edge ? clientY - (start + edge) : Math.max(0, clientY - (end - edge));
      if (over) (scroller ?? window).scrollBy({ top: Math.max(-1, Math.min(1, over / edge)) * MAX_SCROLL, behavior: "instant" });
      update();
      frame = requestAnimationFrame(tick);
    }

    function finish(commit: boolean) {
      cancelAnimationFrame(frame);
      stop.abort();
      cancelRef.current = null;
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
      const valid = commit && to !== from && intact();
      // El orden nuevo y quitar los desplazamientos van en el mismo fotograma; glide lleva cada fila a su sitio.
      // Si se cancela es igual: la arrastrada vuelve deslizándose a donde estaba.
      glide(rows, row, () => {
        delete list!.dataset.dragging;
        delete row.dataset.dragged;
        if (valid) flushSync(() => onMove(from, to));
        rows.forEach((el) => (el.style.transform = ""));
      });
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
    const rows = [...listRef.current!.children] as HTMLElement[];
    glide(rows, rows[from], () => flushSync(() => onMove(from, to)));
    handle.focus({ preventScroll: true }); // al cambiar de sitio en la página, la fila pierde el foco
    handle.scrollIntoView({ block: "nearest" });
  }

  return { listRef, onPointerDown, onKeyDown };
}
