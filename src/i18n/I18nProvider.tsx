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

const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

export function I18nProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  // <html lang="…">: los lectores de pantalla pronuncian bien y el navegador elige la fuente japonesa correcta
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return <LocaleContext value={locale}>{children}</LocaleContext>;
}

export function useLocale(): Locale {
  return use(LocaleContext);
}

export function useT(): Dictionary {
  return DICTIONARIES[use(LocaleContext)];
}
