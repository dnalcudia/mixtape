"use client";
// Navegación. Es de cliente porque usePathname (saber en qué página estamos) solo existe en el navegador.

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "descargar" },
  { href: "/library", label: "biblioteca" },
  { href: "/export", label: "exportar" },
];

export default function Nav() {
  const pathname = usePathname();
  // Pestaña actual (por prefijo: /library?carpeta=3 sigue siendo "biblioteca")
  const current = LINKS.findIndex((l) => (l.href === "/" ? pathname === "/" : pathname.startsWith(l.href)));

  return (
    // viewTransitionName: la navegación es un elemento aparte en la animación y se queda quieta (ver globals.css)
    <nav
      className="mx-auto flex w-full max-w-2xl gap-6 px-6 pt-20 pb-16 text-sm"
      style={{ viewTransitionName: "site-header" }}
    >
      <span className="text-neutral-500">mixtape</span>
      <span className="flex-1" />
      {LINKS.map((link, i) => (
        // <Link> navega sin recargar la página entera (solo cambia el contenido).
        // transitionTypes: una pestaña a la derecha desliza hacia delante; a la izquierda, hacia atrás.
        <Link
          key={link.href}
          href={link.href}
          transitionTypes={i > current ? ["nav-forward"] : i < current ? ["nav-back"] : []}
          className={i === current ? "text-neutral-100" : "text-neutral-600 hover:text-neutral-300"}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
