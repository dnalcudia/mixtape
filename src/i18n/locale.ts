// Idiomas de la interfaz (fase 15). Sin dependencias: lo usan el servidor y el navegador.

export const LOCALES = ["es", "en", "ja"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "es";

// Cookie donde se guarda el idioma elegido con el selector
export const LOCALE_COOKIE = "mixtape-lang";
// Cookie de la furigana en japonés ("1" = encendida; por defecto, apagada)
export const FURIGANA_COOKIE = "mixtape-furigana";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

// Elige idioma a partir de la cabecera Accept-Language que manda el navegador, por ejemplo
// "ja-JP,ja;q=0.9,en-US;q=0.8,en;q=0.7": una lista de idiomas con su preferencia (q, de 0 a 1; sin q = 1).
// Se ordenan por q y gana el primero que tengamos ("ja-JP" cuenta como "ja"). Si ninguno: español.
export function pickLocale(acceptLanguage: string | null | undefined): Locale {
  const wanted = (acceptLanguage ?? "")
    .split(",")
    .map((part, index) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      const weight = q ? Number(q.slice(2)) : 1;
      return { language: tag.split("-")[0].toLowerCase(), weight: Number.isFinite(weight) ? weight : 0, index };
    })
    .filter((w) => w.language && w.weight > 0)
    // Mayor q primero; a igual q, el que venía antes
    .sort((a, b) => b.weight - a.weight || a.index - b.index);

  return wanted.map((w) => w.language).find(isLocale) ?? DEFAULT_LOCALE;
}
