"use client";
// Busca, sin pulsar nada, las portadas de las canciones que aún no la tienen (las de antes de la fase 18, o si no había
// conexión al descargarlas). Pide tandas al servidor hasta terminar; si una tanda no avanza (sin conexión), lo deja para
// la próxima visita.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { CoverBatch } from "@/lib/covers"; // solo el tipo: no arrastra código de servidor
import { useRuby, useT } from "@/i18n/I18nProvider";

export default function CoverFinder({ missing }: { missing: number }) {
  const t = useT();
  const r = useRuby();
  const router = useRouter();
  const [searching, setSearching] = useState(false);
  const needed = missing > 0;

  useEffect(() => {
    if (!needed) return;
    const controller = new AbortController();
    async function run() {
      setSearching(true);
      try {
        for (;;) {
          const response = await fetch("/api/covers", { method: "POST", signal: controller.signal });
          if (!response.ok) break;
          const { done, remaining }: CoverBatch = await response.json();
          if (done > 0) router.refresh(); // se ven según van llegando
          if (done === 0 || remaining === 0) break;
        }
      } catch {
        // Se salió de la página o el servidor se paró: las portadas no son imprescindibles, no hace falta un error
      }
      if (!controller.signal.aborted) setSearching(false);
    }
    run();
    return () => controller.abort();
  }, [needed, router]);

  if (!searching || !needed) return null;
  return <p className="tabular-nums text-neutral-600">{r(t.library.findingCovers(missing))}</p>;
}
