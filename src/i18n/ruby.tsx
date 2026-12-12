// Pinta un texto de la interfaz con furigana: la lectura pequeña, centrada encima de cada grupo de kanji.
//
// HTML tiene <ruby> para esto, pero cuando la lectura es más ancha que los kanji (対象 → たいしょう) el
// navegador separa los kanji para hacerle sitio: "対　象". Aquí la lectura es una capa encima
// (position: absolute, ver .furigana en globals.css) que no ocupa ancho: sobresale por los lados y los kanji
// no se mueven. Para lectores de pantalla va oculta (aria-hidden): leen los kanji, como cualquier texto japonés.
// En japonés las lecturas van siempre en la página; se ven o no según data-furigana (lo pone I18nProvider).
// Así el interruptor no tiene que volver a pintar nada: CSS las muestra u oculta con una transición.
// Sin hooks: sirve en componentes de servidor y de cliente.
import type { ReactNode } from "react";
import { toRubyParts } from "./furigana";
import type { Locale } from "./locale";

export type Rubify = (text: string) => ReactNode;

// En otros idiomas, el texto tal cual
export function rubify(locale: Locale): Rubify {
  if (locale !== "ja") return (text) => text;
  return (text) =>
    toRubyParts(text).map((part, i) =>
      typeof part === "string" ? (
        part
      ) : (
        <span key={i} className="furigana">
          {part.base}
          <span className="furigana-reading" aria-hidden>
            {part.reading}
          </span>
        </span>
      ),
    );
}
