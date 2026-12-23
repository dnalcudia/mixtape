// Página /library. Server Component: lee SQLite directamente, sin pasar por ninguna API.
import { Suspense } from "react";
import { connection } from "next/server";
import { stat } from "node:fs/promises";
import { listPlaylists, listTracks } from "@/lib/db";
import Library, { type LibraryFolder, type LibraryTrack } from "@/components/Library";
import Slide from "@/components/Slide";

// searchParams (?carpeta=3) es una promesa: se espera dentro del <Suspense>, así el resto de la página
// (la navegación, el marco) puede mostrarse al instante mientras llegan los datos.
export default function LibraryPage({ searchParams }: PageProps<"/library">) {
  return (
    <Slide>
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-6 pb-20 text-sm">
        <Suspense fallback={<p className="text-neutral-600">…</p>}>
          <LibraryContent searchParams={searchParams} />
        </Suspense>
      </main>
    </Slide>
  );
}

async function LibraryContent({ searchParams }: Pick<PageProps<"/library">, "searchParams">) {
  await connection(); // datos de cada visita, no de cuando se compiló
  const { carpeta } = await searchParams;
  const folderId = typeof carpeta === "string" && /^\d+$/.test(carpeta) ? Number(carpeta) : null;

  const tracks = await Promise.all(
    listTracks().map(async (track): Promise<LibraryTrack> => {
      // Tamaño real del archivo, para saber cuánto ocupará en el USB
      const size = await stat(track.filePath)
        .then((s) => s.size)
        .catch(() => 0);
      return {
        id: track.id,
        title: track.title,
        artist: track.artist,
        originalTitle: track.originalTitle,
        duration: track.duration,
        size,
        loudness: track.loudness.integrated,
        codec: track.codec,
        musicalKey: track.musicalKey,
        keyStrength: track.keyStrength,
        bpm: track.bpm,
        cover: track.cover,
        coverHue: track.coverHue,
      };
    }),
  );

  // A un Client Component solo se le pueden pasar datos serializables (texto, números, arrays, objetos simples).
  const folders: LibraryFolder[] = listPlaylists().map(({ id, name, trackIds }) => ({ id, name, trackIds }));
  // key: al cambiar de carpeta, la lista empieza de cero (sin búsqueda ni elegidas de la anterior).
  // Con la key en <Slide>, entrar o salir de una carpeta desmonta una vista y monta otra: se deslizan.
  return (
    <Slide key={folderId ?? "root"}>
      <Library tracks={tracks} folders={folders} folderId={folderId} />
    </Slide>
  );
}
