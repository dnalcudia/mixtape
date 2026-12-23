import { describe, expect, it } from "vitest";
import { estimateBytes, loudnormFilter, safeFileName, trackFileNames } from "./exportFormat";

describe("safeFileName: nombres válidos en un USB (FAT32/exFAT)", () => {
  it("quita los caracteres prohibidos", () => {
    expect(safeFileName('AC/DC: "Back" <in> Black?*|\\')).toBe("AC-DC - Back in Black");
  });

  it("conserva acentos, ñ y paréntesis", () => {
    expect(safeFileName("Tití Me Preguntó (feat. X) ñ")).toBe("Tití Me Preguntó (feat. X) ñ");
  });

  it("no termina en punto ni espacio", () => {
    expect(safeFileName("Song...  ")).toBe("Song");
  });

  it("recorta los nombres muy largos", () => {
    expect(safeFileName("a".repeat(300)).length).toBe(100);
  });

  it("nunca devuelve un nombre vacío", () => {
    expect(safeFileName('???')).toBe("sin título");
  });
});

describe("trackFileNames", () => {
  const song = (title: string, artist = "") => ({ title, artist });

  it("solo el título, sin número", () => {
    expect(trackFileNames([song("mezcal", "Peso Pluma"), song("ganga")], "mp3")).toEqual(["mezcal.mp3", "ganga.mp3"]);
  });

  it("los títulos repetidos no se pisan, aunque cambien las mayúsculas", () => {
    expect(
      trackFileNames([song("Hola", "A"), song("HOLA", "B"), song("hola", "B"), song("Hola"), song("Hola")], "m4a"),
    ).toEqual(["Hola.m4a", "HOLA - B.m4a", "hola - B (2).m4a", "Hola (2).m4a", "Hola (3).m4a"]);
  });
});

describe("loudnormFilter: segunda pasada con las mediciones guardadas", () => {
  const measured = { integrated: -6.98, truePeak: 2.74, range: 2.3, threshold: -17.1, offset: -0.39 };

  it("incluye objetivo, mediciones y modo lineal", () => {
    expect(loudnormFilter(measured)).toBe(
      "loudnorm=I=-14:TP=-1:LRA=11:measured_I=-6.98:measured_TP=2.74:measured_LRA=2.3:measured_thresh=-17.1:offset=-0.39:linear=true",
    );
  });

  it("si la canción tiene más rango dinámico que el objetivo, lo respeta (para seguir en modo lineal)", () => {
    expect(loudnormFilter({ ...measured, range: 15.2 })).toContain(":LRA=15.2:");
  });
});

describe("estimateBytes", () => {
  it("calcula el tamaño aproximado según el formato", () => {
    // 3 min: MP3 V0 ≈ 275 kbps → ~6.2 MB; AAC 256 kbps → ~5.8 MB
    expect(Math.round(estimateBytes(180, "mp3") / 1e5) / 10).toBe(6.2);
    expect(Math.round(estimateBytes(180, "m4a") / 1e5) / 10).toBe(5.8);
  });
});
