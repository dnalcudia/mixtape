// Tipos compartidos entre servidor y navegador.
// Este archivo NO importa nada de Node, así que el navegador también puede usarlo.

export type Track = {
  id: string; // id del video de YouTube, p. ej. "qAbc6BpPghQ"
  url: string;
  title: string; // título limpio ("mezcal")
  originalTitle: string; // título tal cual viene de YouTube
  artist: string;
  duration: number | null; // en segundos
  cover?: string; // dirección de la portada (o la miniatura del vídeo), solo para enseñarla en los resultados
  source?: "youtube-music"; // canción de YouTube Music (audio oficial del disco), no un vídeo
};

// Una búsqueda va primero a YouTube Music (canciones, audio oficial) y, si no está ahí, a los vídeos de YouTube
export type SearchSource = "youtube-music" | "youtube";

export type UrlInfo = {
  kind: "track" | "playlist" | "search";
  title: string; // título de la playlist o de la canción, o el texto buscado
  playlistId?: string; // solo en playlists: su id de YouTube (para la carpeta de la biblioteca)
  tracks: Track[];
  page?: number; // solo en búsquedas
  hasMore?: boolean; // ¿hay otra página de resultados?
  source?: SearchSource; // solo en búsquedas: de dónde salen los resultados
  // Solo si se buscó en YouTube Music y se pasó a los vídeos: no tenía la canción, o no respondió
  fallback?: "not-found" | "unavailable";
};

// Una canción en la cola de descargas
export type JobStatus =
  | "queued" // esperando turno
  | "downloading"
  | "measuring" // midiendo el volumen y analizando la tonalidad
  | "done"
  | "skipped" // ya estaba descargada
  | "error";

export type QueueJob = {
  id: string;
  title: string;
  artist: string;
  status: JobStatus;
  progress: number; // 0–100
  error?: string; // código de error (ver src/i18n/dictionaries.ts)
};

// Formato de los errores que devuelve la API. error es casi siempre un código ("noResults"…) que el
// navegador traduce con translateError; si no lo es (salida técnica de ffmpeg), se muestra tal cual.
export type ApiError = { error: string };
