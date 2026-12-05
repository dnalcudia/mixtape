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

  return (
    <nav className="mx-auto flex w-full max-w-2xl gap-6 px-6 pt-20 pb-16 text-sm">
      <span className="text-neutral-500">mixtape</span>
      <span className="flex-1" />
      {LINKS.map((link) => (
        // <Link> navega sin recargar la página entera (solo cambia el contenido)
        <Link
          key={link.href}
          href={link.href}
          className={pathname === link.href ? "text-neutral-100" : "text-neutral-600 hover:text-neutral-300"}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
