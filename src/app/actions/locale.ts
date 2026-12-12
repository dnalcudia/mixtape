"use server";
// Cambiar de idioma: se guarda en una cookie (un año) y la página se vuelve a pintar en el idioma nuevo.
// Como cualquier Server Action, se valida lo que llega.
import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { isLocale, LOCALE_COOKIE } from "@/i18n/locale";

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
