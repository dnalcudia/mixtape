// Página /export. Lee la biblioteca y los destinos (unidades montadas) en el servidor.
import { Suspense } from "react";
import { connection } from "next/server";
import { listTracks } from "@/lib/db";
import { listDestinations } from "@/lib/exporter";
import Exporter from "@/components/Exporter";

export default function ExportPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-6 pb-20 text-sm">
      <Suspense fallback={<p className="text-neutral-600">…</p>}>
        <ExportContent />
      </Suspense>
    </main>
  );
}

async function ExportContent() {
  await connection();
  const [tracks, destinations] = await Promise.all([listTracks(), listDestinations()]);

  return (
    <Exporter
      tracks={tracks.map((t) => ({ id: t.id, title: t.title, artist: t.artist, duration: t.duration }))}
      destinations={destinations}
    />
  );
}
