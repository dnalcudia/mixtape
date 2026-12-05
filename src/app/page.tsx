import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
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
  const { tools } = await checkTools();
  const missing = tools.filter((t) => !t.installed);

  return (
    <Link href="/tools" transitionTypes={["nav-forward"]} className="group flex gap-4 hover:text-neutral-300">
      {missing.length > 0 ? (
        <span className="text-red-400">
          falta {missing.map((t) => t.id).join(" y ")}: instálalo desde herramientas →
        </span>
      ) : (
        <>
          {tools.map((t) => (
            <span key={t.id}>
              {t.id} {t.version}
            </span>
          ))}
          <span className="text-neutral-700 group-hover:text-neutral-300">herramientas →</span>
        </>
      )}
    </Link>
  );
}
