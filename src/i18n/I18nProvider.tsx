"use client";
// Idioma en el navegador. El servidor decide el idioma (getLocale) y lo pasa aquí como un simple texto
// ("ja"); cada componente saca su diccionario con useT().
//
// ¿Por qué no pasar el diccionario entero desde el servidor? Porque tiene funciones (plurales) y
// del servidor al navegador solo viajan datos serializables. Los tres diccionarios son pequeños:
// el navegador los importa directamente.

import { createContext, use, useEffect } from "react";
import { DICTIONARIES, type Dictionary } from "./dictionaries";
import { DEFAULT_LOCALE, type Locale } from "./locale";
import { rubify, type Rubify } from "./ruby";

const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);
const FuriganaContext = createContext(false);

type Props = { locale: Locale; furigana: boolean; children: React.ReactNode };

export function I18nProvider({ locale, furigana, children }: Props) {
  // <html lang="…">: los lectores de pantalla pronuncian bien y el navegador elige la fuente japonesa correcta
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return (
    <LocaleContext value={locale}>
      <FuriganaContext value={furigana}>{children}</FuriganaContext>
    </LocaleContext>
  );
}

export function useLocale(): Locale {
  return use(LocaleContext);
}

export function useT(): Dictionary {
  return DICTIONARIES[use(LocaleContext)];
}

export function useFurigana(): boolean {
  return use(FuriganaContext);
}

// r(texto): para el texto VISIBLE de la interfaz. En japonés con la furigana encendida añade las lecturas;
// si no, devuelve el texto tal cual. Nunca en atributos (placeholder, aria-label, title): no admiten <ruby>.
export function useRuby(): Rubify {
  return rubify(use(LocaleContext), use(FuriganaContext));
}
