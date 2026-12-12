// Idioma en el servidor: el que eligió la persona (cookie) o, si no eligió, el de su navegador.
// cookies() y headers() son datos de cada petición: con Cache Components, quien los lea tiene que estar
// dentro de un <Suspense> (ver src/app/layout.tsx).
import { cookies, headers } from "next/headers";
import { DICTIONARIES, type Dictionary } from "./dictionaries";
import { FURIGANA_COOKIE, isLocale, LOCALE_COOKIE, pickLocale, type Locale } from "./locale";
import { rubify, type Rubify } from "./ruby";

export async function getLocale(): Promise<Locale> {
  const saved = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(saved)) return saved;
  return pickLocale((await headers()).get("accept-language"));
}

export async function getT(): Promise<Dictionary> {
  return DICTIONARIES[await getLocale()];
}

export async function getFurigana(): Promise<boolean> {
  return (await cookies()).get(FURIGANA_COOKIE)?.value === "1";
}

// r(texto): el texto con furigana si toca (japonés con la furigana encendida)
export async function getRuby(): Promise<Rubify> {
  return rubify(await getLocale(), await getFurigana());
}
