// Traduce los errores técnicos de yt-dlp y ffmpeg a frases que dicen qué pasó y qué hacer.
// Recibe la salida de error (stderr) o el error de Node (p. ej. ENOENT = el programa no existe).

// Devuelve un CÓDIGO ("geoBlocked"…), no la frase: el navegador lo traduce al idioma de la interfaz
// (fase 15). La cola de descargas vive en el servidor y no sabe en qué idioma la estás mirando.
import type { ErrorCode } from "@/i18n/dictionaries";

// Orden importante: lo más concreto primero ("no disponible en tu país" antes que "no disponible").
const RULES: [RegExp, ErrorCode][] = [
  [/in your country|geo.?restrict/i, "geoBlocked"],
  [/confirm your age|age.?restricted|inappropriate for some users/i, "ageRestricted"],
  [/members.?only|join this channel/i, "membersOnly"],
  [/private video|is private/i, "privateVideo"],
  [/not a bot|HTTP Error 429|too many requests|HTTP Error 403/i, "rateLimited"],
  [/video unavailable|has been removed|no longer available|not available|does not exist/i, "unavailable"],
  [
    /getaddrinfo|unable to download webpage|timed out|network is unreachable|connection (reset|refused)|ENOTFOUND|ETIMEDOUT/i,
    "offline",
  ],
  [/requested format is not available|unsupported url|unable to extract|signature|nsig/i, "youtubeChanged"],
];

export function friendlyToolError(tool: "yt-dlp" | "ffmpeg", detail: string, code?: string): ErrorCode {
  if (code === "ENOENT") return tool === "yt-dlp" ? "missingYtdlp" : "missingFfmpeg";
  if (tool === "ffmpeg") return "ffmpegFailed";
  for (const [pattern, message] of RULES) if (pattern.test(detail)) return message;
  return "downloadFailed";
}
