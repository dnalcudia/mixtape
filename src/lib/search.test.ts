import { describe, expect, it } from "vitest";
import { editDistance, filterByQuery, matchesLoosely, matchesQuery, normalize } from "./search";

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

describe("editDistance", () => {
  it("cuenta letras cambiadas, de más, de menos e intercambiadas", () => {
    expect(editDistance("bunny", "bunny")).toBe(0);
    expect(editDistance("buny", "bunny")).toBe(1);
    expect(editDistance("bnuny", "bunny")).toBe(1);
    expect(editDistance("canservero", "canserbero")).toBe(1);
    expect(editDistance("", "abc")).toBe(3);
  });
});

describe("matchesLoosely", () => {
  it("perdona una errata por palabra, y dos en las largas", () => {
    expect(matchesLoosely("Tití Me Preguntó Bad Bunny", "bad buny titi")).toBe(true);
    expect(matchesLoosely("Es Épico Canserbero", "camservero")).toBe(true);
  });
  it("también a medio escribir", () => {
    expect(matchesLoosely("Es Épico Canserbero", "camser")).toBe(true);
  });
  it("en palabras cortas, ninguna", () => {
    expect(matchesLoosely("La Sal", "sol")).toBe(false);
  });
});

describe("filterByQuery", () => {
  const songs = ["Amor", "Amar", "Bad Bunny"];
  it("bien escrita, solo lo exacto", () => {
    expect(filterByQuery(songs, (s) => s, "amor")).toEqual(["Amor"]);
  });
  it("con errata, lo parecido", () => {
    expect(filterByQuery(songs, (s) => s, "bad buny")).toEqual(["Bad Bunny"]);
  });
});
