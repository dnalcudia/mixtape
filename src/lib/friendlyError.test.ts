import { describe, expect, it } from "vitest";
import { friendlyToolError } from "./friendlyError";
import es from "../i18n/es";

describe("friendlyToolError", () => {
  it("programa no instalado", () => {
    expect(friendlyToolError("yt-dlp", "", "ENOENT")).toBe("missingYtdlp");
    expect(friendlyToolError("ffmpeg", "", "ENOENT")).toBe("missingFfmpeg");
  });
  it("errores típicos de YouTube", () => {
    expect(friendlyToolError("yt-dlp", "ERROR: [youtube] abc: Video unavailable")).toBe("unavailable");
    expect(friendlyToolError("yt-dlp", "ERROR: [youtube] abc: Private video. Sign in")).toBe("privateVideo");
    expect(friendlyToolError("yt-dlp", "The uploader has not made this video available in your country")).toBe(
      "geoBlocked",
    );
    expect(friendlyToolError("yt-dlp", "Sign in to confirm your age")).toBe("ageRestricted");
    expect(friendlyToolError("yt-dlp", "Sign in to confirm you’re not a bot")).toBe("rateLimited");
    expect(
      friendlyToolError("yt-dlp", "Unable to download webpage: <urlopen error [Errno 8] getaddrinfo failed>"),
    ).toBe("offline");
    expect(friendlyToolError("yt-dlp", "nsig extraction failed")).toBe("youtubeChanged");
  });
  it("cualquier otra cosa: sugerencia general", () => {
    expect(friendlyToolError("yt-dlp", "algo raro")).toBe("downloadFailed");
  });
  it("cada código tiene su frase", () => {
    expect(es.errors[friendlyToolError("yt-dlp", "algo raro")]).toMatch(/actualizar yt-dlp/);
  });
});
