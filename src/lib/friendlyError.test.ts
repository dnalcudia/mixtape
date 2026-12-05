import { describe, expect, it } from "vitest";
import { friendlyToolError } from "./friendlyError";

describe("friendlyToolError", () => {
  it("programa no instalado", () => {
    expect(friendlyToolError("yt-dlp", "", "ENOENT")).toBe("falta yt-dlp: instálalo en herramientas");
    expect(friendlyToolError("ffmpeg", "", "ENOENT")).toBe("falta ffmpeg: instálalo en herramientas");
  });
  it("errores típicos de YouTube", () => {
    expect(friendlyToolError("yt-dlp", "ERROR: [youtube] abc: Video unavailable")).toBe(
      "este vídeo ya no está disponible",
    );
    expect(friendlyToolError("yt-dlp", "ERROR: [youtube] abc: Private video. Sign in")).toBe("es un vídeo privado");
    expect(friendlyToolError("yt-dlp", "The uploader has not made this video available in your country")).toBe(
      "no está disponible en tu país",
    );
    expect(friendlyToolError("yt-dlp", "Sign in to confirm your age")).toMatch(/edad/);
    expect(friendlyToolError("yt-dlp", "Sign in to confirm you’re not a bot")).toMatch(/limitando/);
    expect(
      friendlyToolError("yt-dlp", "Unable to download webpage: <urlopen error [Errno 8] getaddrinfo failed>"),
    ).toMatch(/internet/);
    expect(friendlyToolError("yt-dlp", "nsig extraction failed")).toMatch(/cambió algo/);
  });
  it("cualquier otra cosa: sugerencia general", () => {
    expect(friendlyToolError("yt-dlp", "algo raro")).toMatch(/actualizar yt-dlp/);
  });
});
