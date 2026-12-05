// Página /library. Server Component: lee SQLite directamente, sin pasar por ninguna API.
import { Suspense } from "react";
import { connection } from "next/server";
import { stat } from "node:fs/promises";
import { listTracks } from "@/lib/db";
import Library, { type LibraryTrack } from "@/components/Library";

export default function LibraryPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-6 pb-20 text-sm">
      <Suspense fallback={<p className="text-neutral-600">…</p>}>
        <LibraryContent />
      </Suspense>
    </main>
  );
}

async function LibraryContent() {
  await connection(); // datos de cada visita, no de cuando se compiló

  const tracks = await Promise.all(
    listTracks().map(async (track): Promise<LibraryTrack> => {
      // Tamaño real del archivo, para saber cuánto ocupará en el USB
      const size = await stat(track.filePath).then((s) => s.size).catch(() => 0);
      return {
        id: track.id,
        title: track.title,
        artist: track.artist,
        originalTitle: track.originalTitle,
        duration: track.duration,
        size,
        loudness: track.loudness.integrated,
        codec: track.codec,
      };
    }),
  );

  // A un Client Component solo se le pueden pasar datos serializables (texto, números, arrays, objetos simples).
  return <Library tracks={tracks} />;
}
