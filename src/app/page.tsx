import { Suspense } from "react";
import { connection } from "next/server";
import { checkTools } from "@/lib/tools";
import UrlPreview from "@/components/UrlPreview";
import DownloadQueue from "@/components/DownloadQueue";

// Esta página es un Server Component (el valor por defecto en el App Router).
// Dentro usa <UrlPreview />, que es un Client Component: el servidor envía su HTML inicial
// y luego el navegador lo "hidrata" para que responda a clics y escritura.
export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-6 py-16">
      <header>
        <h1 className="text-4xl font-bold tracking-tight">Mixtape</h1>
        <p className="mt-2 text-neutral-500">
          Descarga música y prepárala para tu USB o tu iPod.
        </p>
      </header>

      <UrlPreview />
      <DownloadQueue />

      <footer className="mt-auto text-sm text-neutral-500">
        {/* Parte dinámica: se calcula en cada visita. Mientras tanto se muestra el fallback. */}
        <Suspense fallback={<span>Comprobando herramientas…</span>}>
          <ToolStatus />
        </Suspense>
      </footer>
    </main>
  );
}

async function ToolStatus() {
  // Le dice a Next: "esto depende de la petición, no lo guardes al compilar".
  await connection();
  const tools = await checkTools();

  return (
    <ul className="flex gap-6">
      {tools.map((tool) => (
        <li key={tool.name}>
          <span className="font-mono">{tool.name}</span>{" "}
          {tool.version ? (
            <span className="text-green-600">✓ {tool.version}</span>
          ) : (
            <span className="text-red-600">
              ✗ no instalada (<code>brew install {tool.name}</code>)
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
