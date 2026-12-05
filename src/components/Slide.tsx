// Deslizamiento direccional entre pantallas (View Transitions de React + el navegador).
//
// Cada navegación lleva un "tipo": nav-forward (hacia la derecha: más adentro, o la pestaña siguiente)
// o nav-back (hacia la izquierda: volver). Al montarse o desmontarse este componente, el navegador hace
// una foto del contenido viejo y del nuevo y los anima con el CSS de globals.css (.nav-forward / .nav-back).
// Sin tipo (p. ej. router.refresh() tras guardar algo) no hay animación: default "none".
import { ViewTransition } from "react";

const DIRECTIONS = { "nav-forward": "nav-forward", "nav-back": "nav-back", default: "none" };

export default function Slide({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter={DIRECTIONS} exit={DIRECTIONS} default="none">
      {children}
    </ViewTransition>
  );
}
