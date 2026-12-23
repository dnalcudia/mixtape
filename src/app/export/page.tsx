// Página /export. Lee la biblioteca y los destinos (unidades montadas) en el servidor.
import { Suspense } from "react";
import { connection } from "next/server";
import { listPlaylists, listTracks } from "@/lib/db";
import { listDestinations } from "@/lib/exporter";
import Exporter from "@/components/Exporter";
import Slide from "@/components/Slide";

export default function ExportPage({ searchParams }: PageProps<"/export">) {
  return (
    <Slide>
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-6 pb-20 text-sm">
        <Suspense fallback={<p className="text-neutral-600">…</p>}>
          <ExportContent searchParams={searchParams} />
        </Suspense>
      </main>
    </Slide>
  );
}

async function ExportContent({ searchParams }: Pick<PageProps<"/export">, "searchParams">) {
  await connection();
  const { carpeta } = await searchParams;
  const initialFolderId = typeof carpeta === "string" && /^\d+$/.test(carpeta) ? Number(carpeta) : null;
  const [tracks, destinations] = await Promise.all([listTracks(), listDestinations()]);

  return (
    <Exporter
      tracks={tracks.map((t) => ({
        id: t.id,
        title: t.title,
        artist: t.artist,
        duration: t.duration,
        musicalKey: t.musicalKey,
        bpm: t.bpm,
        strength: t.keyStrength,
        cover: t.cover,
      }))}
      folders={listPlaylists().map(({ id, name, trackIds }) => ({ id, name, trackIds }))}
      initialFolderId={initialFolderId}
      destinations={destinations}
    />
  );
}
