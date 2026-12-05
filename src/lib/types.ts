// Tipos compartidos entre servidor y navegador.
// Este archivo NO importa nada de Node, así que el navegador también puede usarlo.

export type Track = {
  id: string; // id del video de YouTube, p. ej. "qAbc6BpPghQ"
  url: string;
  title: string; // título limpio ("mezcal")
  originalTitle: string; // título tal cual viene de YouTube
  artist: string;
  duration: number | null; // en segundos
};

export type UrlInfo = {
  kind: "track" | "playlist";
  title: string; // título de la playlist o de la canción
  tracks: Track[];
};

// Formato de los errores que devuelve la API
export type ApiError = { error: string };
