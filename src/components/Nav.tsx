"use client";
// Navegación. Es de cliente porque usePathname (saber en qué página estamos) solo existe en el navegador.
// Junto a "mixtape", el selector de idioma: "es · en · ja" y, en japonés, el interruptor "ふりがな".

import { Fragment, useTransition } from "react";
import Link from "next/link";
import DownloadQueue from "./DownloadQueue";
import { usePathname } from "next/navigation";
import { setLocale } from "@/app/actions/locale";
import { useFurigana, useLocale, useRuby, useT } from "@/i18n/I18nProvider";
import { LOCALES } from "@/i18n/locale";

export default function Nav() {
  const pathname = usePathname();
  const t = useT();
  const locale = useLocale();
  const furigana = useFurigana();
  const r = useRuby();
  const [changing, startTransition] = useTransition();
  const links = [
    { href: "/", label: t.nav.download },
    { href: "/library", label: t.nav.library },
    { href: "/export", label: t.nav.export },
  ];
  // Pestaña actual (por prefijo: /library?carpeta=3 sigue siendo "biblioteca")
  const current = links.findIndex((l) => (l.href === "/" ? pathname === "/" : pathname.startsWith(l.href)));

  return (
    // viewTransitionName: la navegación es un elemento aparte en la animación y se queda quieta (ver globals.css)
    <nav
      className="relative z-20 mx-auto flex w-full max-w-2xl flex-wrap items-baseline gap-x-6 gap-y-4 px-6 pt-20 pb-16 text-sm"
      style={{ viewTransitionName: "site-header" }}
    >
      <Link href="/" transitionTypes={current === 0 ? [] : ["nav-back"]} className="text-neutral-500 hover:text-white">
        mixtape
      </Link>
      {/* Idioma: el actual en claro. Cambiarlo guarda la cookie y vuelve a pintar la página (lo que suena sigue sonando) */}
      <span
        className={`flex gap-1.5 text-xs text-neutral-600 ${changing ? "opacity-50" : ""}`}
        role="group"
        aria-label={t.nav.language}
      >
        {LOCALES.map((code, i) => (
          <span key={code} className="flex gap-1.5">
            {i > 0 && <span aria-hidden>·</span>}
            <button
              onClick={() => code !== locale && startTransition(() => setLocale(code))}
              className={code === locale ? "text-neutral-300" : "transition-colors hover:text-neutral-300"}
              aria-pressed={code === locale}
              lang={code}
            >
              {code}
            </button>
          </span>
        ))}
      </span>
      {/* Solo en japonés: lecturas en hiragana sobre los kanji (se guarda en una cookie, como el idioma) */}
      {locale === "ja" && (
        <button
          onClick={furigana.toggle}
          className={`text-xs transition-colors ${furigana.on ? "text-neutral-300" : "text-neutral-600 hover:text-neutral-300"}`}
          aria-pressed={furigana.on}
          title={t.nav.furigana}
        >
          ふりがな
        </button>
      )}
      {/* A la derecha; en una ventana estrecha pasan a una segunda línea (flex-wrap) */}
      <span className="flex gap-6 sm:ml-auto">
        {links.map((link, i) => (
          // <Link> navega sin recargar la página entera (solo cambia el contenido).
          // transitionTypes: una pestaña a la derecha desliza hacia delante; a la izquierda, hacia atrás.
          <Fragment key={link.href}>
          <Link
            href={link.href}
            transitionTypes={i > current ? ["nav-forward"] : i < current ? ["nav-back"] : []}
            className={i === current ? "text-neutral-100" : "text-neutral-600 hover:text-neutral-300"}
          >
            {r(link.label)}
          </Link>
          {link.href === "/" && <span className="-ml-4 empty:hidden"><DownloadQueue /></span>}
          </Fragment>
        ))}
      </span>
    </nav>
  );
}
