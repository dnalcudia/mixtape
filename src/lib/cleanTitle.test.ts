import { describe, expect, it } from "vitest";
import { cleanTrack } from "./cleanTitle";

// Atajo: limpia y devuelve { title, artist }
const clean = (title: string, artist: string, track?: string | null) =>
  cleanTrack({ title, artist, track });

describe("cleanTrack: quita el ruido del título", () => {
  it.each([
    ["Tití Me Preguntó (Video Oficial)", "Tití Me Preguntó"],
    ["Cualquier cosa (Letra)", "Cualquier cosa"],
    ["Cualquier cosa (Letra/Lyrics)", "Cualquier cosa"],
    ["Song [Official Audio]", "Song"],
    ["Song (Official 4K Video) [HD]", "Song"],
    ["Song (Visualizer)", "Song"],
    ["Song | Official Video", "Song"],
    ["Song 🔥🔥 #corridos #2026", "Song"],
    // formatos de archivo y calidad
    ["I CAN’T STOP ME [MP3] [Eyes wide open]", "I CAN’T STOP ME [Eyes wide open]"],
    ["Song (FLAC)", "Song"],
    ["Song [320kbps]", "Song"],
    ["Song (Audio MP3 HQ)", "Song"],
  ])("%s → %s", (input, expected) => {
    expect(clean(input, "Alguien").title).toBe(expected);
  });

  it("conserva lo que distingue una versión", () => {
    expect(clean("Song (feat. Wyclef Jean) (Official Video)", "X").title).toBe(
      "Song (feat. Wyclef Jean)",
    );
    expect(clean("Song (En Vivo)", "X").title).toBe("Song (En Vivo)");
    expect(clean("Song (Remix)", "X").title).toBe("Song (Remix)");
    // si el paréntesis mezcla ruido y algo útil, se queda solo lo útil
    expect(clean("Song (Official Remix Video)", "X").title).toBe("Song (Remix)");
  });
});

describe("cleanTrack: quita el artista del título", () => {
  it("artista a la izquierda", () => {
    expect(clean("Bad Bunny - Tití Me Preguntó (Video Oficial)", "Bad Bunny").title).toBe(
      "Tití Me Preguntó",
    );
  });

  it("artista a la derecha", () => {
    expect(clean("mezcal - Peso Pluma & Tito Double P (Lyric Video)", "Peso Pluma").title).toBe(
      "mezcal",
    );
  });

  it("acepta guiones largos y no distingue acentos ni mayúsculas", () => {
    expect(clean("BELINDA – Lo Siento", "Belinda").title).toBe("Lo Siento");
    expect(clean("Ráuw Alejandro - Todo de Ti", "Rauw Alejandro").title).toBe("Todo de Ti");
  });

  it("si no reconoce al artista, asume 'Artista - Canción'", () => {
    expect(clean("Queen – Bohemian Rhapsody [Official Video Remastered]", "Queen Official").title).toBe(
      "Bohemian Rhapsody",
    );
  });

  it("deja el título intacto si no hay guion", () => {
    expect(clean("Bohemian Rhapsody", "Queen").title).toBe("Bohemian Rhapsody");
  });
});

describe("cleanTrack: artistas", () => {
  it("toma los colaboradores del título si el canal solo da uno", () => {
    expect(clean("ganga - Peso Pluma, Tito Double P, El Randal (Lyric Video)", "Peso Pluma")).toEqual({
      title: "ganga",
      artist: "Peso Pluma, Tito Double P, El Randal",
    });
  });

  it("mantiene el artista dado si ya trae los mismos o más nombres", () => {
    expect(
      clean("mezcal - Peso Pluma & Tito Double P (Lyric Video)", "Peso Pluma, Tito Double P").artist,
    ).toBe("Peso Pluma, Tito Double P");
  });
});

describe("cleanTrack: campo track de YouTube Music", () => {
  it("si existe, manda sobre el título del video", () => {
    expect(clean("Lo que sea (Official Video)", "Artista", "Nombre Real").title).toBe("Nombre Real");
  });

  it("si viene vacío, se ignora", () => {
    expect(clean("Song (Lyrics)", "X", null).title).toBe("Song");
  });
});

describe("cleanTrack: nunca devuelve un título vacío", () => {
  it("si todo era ruido, se queda el original", () => {
    expect(clean("(Official Video)", "X").title).toBe("(Official Video)");
  });
});
