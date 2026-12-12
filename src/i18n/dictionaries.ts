// Los tres diccionarios juntos y lo que se hace con ellos en servidor y navegador.
import es, { type Dictionary } from "./es";
import en from "./en";
import ja from "./ja";
import type { Locale } from "./locale";

export type { Dictionary };
export const DICTIONARIES: Record<Locale, Dictionary> = { es, en, ja };

// Código de error que manda el servidor ("geoBlocked"…): las claves de errors en el diccionario.
export type ErrorCode = keyof Dictionary["errors"];

export function isErrorCode(value: string): value is ErrorCode {
  return Object.hasOwn(es.errors, value);
}

// Texto de un error para mostrarlo: si es un código conocido, su traducción; si no (p. ej. la última línea
// de ffmpeg, que es técnica y en inglés), tal cual.
export function translateError(t: Dictionary, message: string): string {
  return isErrorCode(message) ? t.errors[message] : message;
}
