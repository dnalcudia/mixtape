"use client";
// Idioma en el navegador. El servidor decide el idioma (getLocale) y lo pasa aquí como un simple texto
// ("ja"); cada componente saca su diccionario con useT().
//
// ¿Por qué no pasar el diccionario entero desde el servidor? Porque tiene funciones (plurales) y
// del servidor al navegador solo viajan datos serializables. Los tres diccionarios son pequeños:
// el navegador los importa directamente.

import { createContext, use, useEffect, useState } from "react";
import { setFurigana } from "@/app/actions/locale";
import { DICTIONARIES, type Dictionary } from "./dictionaries";
import { DEFAULT_LOCALE, type Locale } from "./locale";
import { rubify, type Rubify } from "./ruby";

const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);
const FuriganaContext = createContext<{ on: boolean; toggle: () => void }>({ on: false, toggle: () => {} });

type Props = { locale: Locale; furigana: boolean; children: React.ReactNode };

export function I18nProvider({ locale, furigana, children }: Props) {
  // La furigana se enciende y apaga aquí mismo, al instante (la cookie se guarda en segundo plano)
  const [on, setOn] = useState(furigana);
  const toggle = () => {
    setOn(!on);
    void setFurigana(!on);
  };
  // <html lang="…">: los lectores de pantalla pronuncian bien y el navegador elige la fuente japonesa correcta
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return (
    <LocaleContext value={locale}>
      <FuriganaContext value={{ on, toggle }}>
        {/* display: contents → no cambia el diseño; solo sirve para que el CSS sepa si mostrar las lecturas */}
        <div className="contents" data-furigana={on ? "" : undefined}>
          {children}
        </div>
      </FuriganaContext>
    </LocaleContext>
  );
}

export function useLocale(): Locale {
  return use(LocaleContext);
}

export function useT(): Dictionary {
  return DICTIONARIES[use(LocaleContext)];
}

export function useFurigana(): { on: boolean; toggle: () => void } {
  return use(FuriganaContext);
}

// r(texto): para el texto VISIBLE de la interfaz. En japonés añade las lecturas (visibles solo con la
// furigana encendida); si no, devuelve el texto tal cual. Nunca en atributos (placeholder, aria-label,
// title): no admiten etiquetas.
export function useRuby(): Rubify {
  return rubify(use(LocaleContext));
}
