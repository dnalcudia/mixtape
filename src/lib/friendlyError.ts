// Traduce los errores técnicos de yt-dlp y ffmpeg a frases que dicen qué pasó y qué hacer.
// Recibe la salida de error (stderr) o el error de Node (p. ej. ENOENT = el programa no existe).

const TOOLS_HINT = "actualiza yt-dlp en herramientas";

// Orden importante: lo más concreto primero ("no disponible en tu país" antes que "no disponible").
const RULES: [RegExp, string][] = [
  [/in your country|geo.?restrict/i, "no está disponible en tu país"],
  [
    /confirm your age|age.?restricted|inappropriate for some users/i,
    "YouTube pide confirmar la edad: no se puede descargar sin iniciar sesión",
  ],
  [/members.?only|join this channel/i, "es solo para miembros del canal"],
  [/private video|is private/i, "es un vídeo privado"],
  [
    /not a bot|HTTP Error 429|too many requests|HTTP Error 403/i,
    `YouTube está limitando las descargas: espera unos minutos o ${TOOLS_HINT}`,
  ],
  [
    /video unavailable|has been removed|no longer available|not available|does not exist/i,
    "este vídeo ya no está disponible",
  ],
  [
    /getaddrinfo|unable to download webpage|timed out|network is unreachable|connection (reset|refused)|ENOTFOUND|ETIMEDOUT/i,
    "sin conexión con YouTube: revisa tu internet",
  ],
  [
    /requested format is not available|unsupported url|unable to extract|signature|nsig/i,
    `YouTube cambió algo: ${TOOLS_HINT}`,
  ],
];

export function friendlyToolError(tool: "yt-dlp" | "ffmpeg", detail: string, code?: string): string {
  if (code === "ENOENT") return `falta ${tool}: instálalo en herramientas`;
  if (tool === "ffmpeg") return "ffmpeg no pudo procesar el audio: prueba a actualizarlo en herramientas";
  for (const [pattern, message] of RULES) if (pattern.test(detail)) return message;
  return "YouTube no dejó descargarla: prueba a actualizar yt-dlp en herramientas";
}
