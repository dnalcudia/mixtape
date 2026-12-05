import { Suspense } from "react";
import { connection } from "next/server";
import { checkTools } from "@/lib/tools";
import UrlPreview from "@/components/UrlPreview";
import DownloadQueue from "@/components/DownloadQueue";
import Slide from "@/components/Slide";

// Esta página es un Server Component. Dentro usa Client Components (UrlPreview, DownloadQueue):
// el servidor envía su HTML inicial y luego el navegador los "hidrata" para que respondan.
export default function Home() {
  return (
    <Slide>
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-16 px-6 pb-20 text-sm">
        <UrlPreview />
        <DownloadQueue />

        <footer className="mt-auto text-xs text-neutral-600">
          {/* Parte dinámica: se calcula en cada visita. Mientras tanto se muestra el fallback. */}
          <Suspense fallback={<span>…</span>}>
            <ToolStatus />
          </Suspense>
        </footer>
      </main>
    </Slide>
  );
}

async function ToolStatus() {
  // Le dice a Next: "esto depende de la petición, no lo guardes al compilar".
  await connection();
  const tools = await checkTools();

  return (
    <p className="flex gap-4">
      {tools.map((tool) =>
        tool.version ? (
          <span key={tool.name}>
            {tool.name} {tool.version}
          </span>
        ) : (
          <span key={tool.name} className="text-red-400">
            falta {tool.name} — brew install {tool.name}
          </span>
        ),
      )}
    </p>
  );
}
