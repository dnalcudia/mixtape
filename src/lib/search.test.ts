import { describe, expect, it } from "vitest";
import { matchesQuery, normalize } from "./search";

describe("normalize", () => {
  it("quita acentos, la tilde de la ñ y las mayúsculas", () => {
    expect(normalize("Canción del ÑANDÚ")).toBe("cancion del nandu");
  });
});

describe("matchesQuery", () => {
  const song = "Canción del Ñandú Álvaro Soler";
  it("encuentra palabras sueltas aunque haya otras en medio", () => {
    expect(matchesQuery(song, "cancion nandu")).toBe(true);
  });
  it("en cualquier orden, y mezclando título y artista", () => {
    expect(matchesQuery(song, "soler nandu")).toBe(true);
  });
  it("sirve con partes de palabra y con espacios de sobra", () => {
    expect(matchesQuery(song, "  cANC   ñan ")).toBe(true);
  });
  it("todas las palabras tienen que estar", () => {
    expect(matchesQuery(song, "cancion zebra")).toBe(false);
  });
  it("una búsqueda vacía lo encuentra todo", () => {
    expect(matchesQuery(song, "   ")).toBe(true);
  });
});
