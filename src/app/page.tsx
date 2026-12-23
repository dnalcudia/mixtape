import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { listPlaylists, listTracks } from "@/lib/db";
import { checkTools } from "@/lib/tools";
import { getRuby, getT } from "@/i18n/server";
import UrlPreview from "@/components/UrlPreview";
import Slide from "@/components/Slide";

// Esta página es un Server Component. Dentro usa Client Components (UrlPreview):
// el servidor envía su HTML inicial y luego el navegador los "hidrata" para que respondan.
export default function Home() {
  return (
    <Slide>
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-12 px-6 pb-20 text-sm">
        <Suspense fallback={null}>
          <Search />
        </Suspense>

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

// El buscador recibe qué canciones tienes, para avisar en los resultados. Al terminar una descarga, LibraryRefresh pide
// la página otra vez y esta lista llega al día.
async function Search() {
  await connection();
  return (
    <UrlPreview
      library={listTracks().map(({ id, title, artist }) => ({ id, title, artist }))}
      folders={listPlaylists().map(({ id, name }) => ({ id, name }))}
    />
  );
}

async function ToolStatus() {
  // Le dice a Next: "esto depende de la petición, no lo guardes al compilar".
  await connection();
  const [{ tools }, t, r] = await Promise.all([checkTools(), getT(), getRuby()]);
  const missing = tools.filter((t) => !t.installed);

  // Si todo está instalado, basta un enlace discreto; si falta algo, se avisa en rojo
  return missing.length > 0 ? (
    <Link href="/tools" transitionTypes={["nav-forward"]} className="text-red-400 hover:text-red-300">
      {r(t.download.missingTools(missing.map((tool) => tool.id)))}
    </Link>
  ) : (
    <Link href="/tools" transitionTypes={["nav-forward"]} className="text-neutral-600 hover:text-neutral-300">
      {r(t.common.tools)}
    </Link>
  );
}
