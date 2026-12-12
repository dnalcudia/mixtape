"use server";
// Cambiar de idioma: se guarda en una cookie (un año) y la página se vuelve a pintar en el idioma nuevo.
// Como cualquier Server Action, se valida lo que llega.
import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { FURIGANA_COOKIE, isLocale, LOCALE_COOKIE } from "@/i18n/locale";

export async function setLocale(locale: unknown): Promise<void> {
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, {
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    path: "/",
    httpOnly: true, // solo la lee el servidor
  });
  refresh();
}

// Furigana encendida o apagada (solo se nota en japonés). Sin refresh(): el navegador ya la ha
// mostrado u ocultado al pulsar; esto solo la recuerda para la próxima vez.
export async function setFurigana(on: unknown): Promise<void> {
  if (typeof on !== "boolean") return;
  (await cookies()).set(FURIGANA_COOKIE, on ? "1" : "0", {
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    path: "/",
    httpOnly: true,
  });
}
