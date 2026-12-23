import type { Metadata } from "next";
import { Suspense } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import LibraryRefresh from "@/components/LibraryRefresh";
import Nav from "@/components/Nav";
import PlayerProvider from "@/components/PlayerProvider";
import SearchShortcut from "@/components/SearchShortcut";
import { I18nProvider } from "@/i18n/I18nProvider";
import { getFurigana, getLocale } from "@/i18n/server";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Mixtape",
  description: "Descarga música y prepárala para tu USB o tu iPod",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        {/* El idioma sale de la cookie o del navegador: un dato de cada petición, que con Cache Components
            solo se puede leer dentro de un <Suspense>. Las páginas ya eran dinámicas, así que no se pierde nada. */}
        <Suspense fallback={null}>
          <LocalizedApp>{children}</LocalizedApp>
        </Suspense>
      </body>
    </html>
  );
}

async function LocalizedApp({ children }: { children: React.ReactNode }) {
  const [locale, furigana] = await Promise.all([getLocale(), getFurigana()]);
  return (
    <I18nProvider locale={locale} furigana={furigana}>
      {/* El reproductor envuelve toda la app: sigue sonando al cambiar de página (y de idioma) */}
      <PlayerProvider>
        <LibraryRefresh />
        <SearchShortcut />
        <Nav />
        {children}
      </PlayerProvider>
    </I18nProvider>
  );
}
