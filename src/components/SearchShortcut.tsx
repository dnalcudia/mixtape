"use client";
// Tecla "/": lleva al buscador de la pantalla en la que estés (los campos marcados con data-search). No dibuja nada.
import { useEffect } from "react";

export default function SearchShortcut() {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target;
      if (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !["checkbox", "range"].includes(el.type)))
        return; // escribiendo en un campo, "/" es una barra
      // Next deja ocultas las pantallas visitadas hace poco: se busca el campo que se ve. Detrás de "sonando" tampoco vale (inert)
      const field = [...document.querySelectorAll<HTMLInputElement>("[data-search]")].find(
        (input) => input.checkVisibility() && !input.closest("[inert]"),
      );
      if (!field) return;
      e.preventDefault(); // que la "/" no se escriba en el campo
      field.focus();
      field.select();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return null;
}
