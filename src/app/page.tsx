import { Suspense } from "react";
import { connection } from "next/server";
import { comprobarHerramientas } from "@/lib/herramientas";

// Esta página es un Server Component (el valor por defecto en el App Router):
// se ejecuta en el servidor, puede lanzar comandos del sistema
// y al navegador solo le llega el HTML resultante.
export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-10 px-6 py-16">
      {/* Parte estática: Next la prerenderiza al compilar */}
      <header>
        <h1 className="text-4xl font-bold tracking-tight">Mixtape</h1>
        <p className="mt-2 text-neutral-500">
          Descarga música y prepárala para tu USB o tu iPod.
        </p>
      </header>

      <section className="rounded-xl border border-neutral-200 p-6 dark:border-neutral-800">
        <h2 className="text-lg font-semibold">Herramientas del sistema</h2>
        {/* Parte dinámica: se calcula en cada visita. Mientras tanto se muestra el fallback. */}
        <Suspense fallback={<p className="mt-4 text-neutral-500">Comprobando…</p>}>
          <EstadoHerramientas />
        </Suspense>
      </section>
    </main>
  );
}

async function EstadoHerramientas() {
  // Le dice a Next: "esto depende de la petición, no lo guardes al compilar".
  await connection();
  const herramientas = await comprobarHerramientas();
  const todoListo = herramientas.every((h) => h.version);

  return (
    <>
      <ul className="mt-4 flex flex-col gap-2">
        {herramientas.map((h) => (
          <li key={h.nombre} className="flex items-center justify-between">
            <span className="font-mono">{h.nombre}</span>
            {h.version ? (
              <span className="text-green-600">✓ {h.version}</span>
            ) : (
              <span className="text-red-600">✗ no instalada</span>
            )}
          </li>
        ))}
      </ul>
      {!todoListo && (
        <p className="mt-4 text-sm text-neutral-500">
          Instálalas con <code className="font-mono">brew install yt-dlp ffmpeg</code>.
        </p>
      )}
    </>
  );
}
