"use client";
// Botón flotante para ir rápido arriba o abajo cuando la página es larga.
// En la mitad de arriba de la página apunta hacia abajo (↓ al final); en la de abajo, hacia arriba (↑ al principio).

import { useEffect, useState } from "react";
import { useT } from "@/i18n/I18nProvider";

type Direction = "up" | "down" | null; // null = página corta, no se muestra

export default function ScrollButton({ raised }: { raised: boolean }) {
  const t = useT();
  const [direction, setDirection] = useState<Direction>(null);

  useEffect(() => {
    function update() {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      // Aparece en cualquier pantalla en cuanto queda más de media pantalla de contenido fuera de la vista
      if (scrollable < window.innerHeight * 0.5) setDirection(null);
      else setDirection(window.scrollY > scrollable / 2 ? "up" : "down");
    }
    update();
    window.addEventListener("scroll", update, { passive: true }); // passive: no bloquea el desplazamiento
    window.addEventListener("resize", update);
    // El contenido cambia sin hacer scroll (buscar, cambiar de página…): se vigila el alto del documento
    const observer = new ResizeObserver(update);
    observer.observe(document.body);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      observer.disconnect();
    };
  }, []);

  if (!direction) return null;

  return (
    <button
      onClick={() =>
        window.scrollTo({ top: direction === "up" ? 0 : document.documentElement.scrollHeight, behavior: "smooth" })
      }
      className={`fixed right-6 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-neutral-800 bg-[#0a0a0a] text-neutral-500 transition-[bottom] hover:border-neutral-600 hover:text-neutral-200 ${raised ? "bottom-24" : "bottom-6"}`}
      aria-label={direction === "up" ? t.player.toTop : t.player.toBottom}
      style={{ viewTransitionName: "scroll-button" }} // capa propia en las transiciones (ver globals.css)
    >
      {direction === "up" ? "↑" : "↓"}
    </button>
  );
}
