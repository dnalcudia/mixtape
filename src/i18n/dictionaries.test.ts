import { describe, expect, it } from "vitest";
import { DICTIONARIES, isErrorCode, translateError } from "./dictionaries";

// Recorre un diccionario y devuelve cada texto con su ruta ("library.back"). Las funciones se prueban con datos.
function texts(value: unknown, path = ""): [string, string][] {
  if (typeof value === "string") return [[path, value]];
  // Las funciones se llaman con datos de ejemplo (la de herramientas que faltan recibe una lista)
  if (typeof value === "function") {
    const args = path.endsWith("missingTools") ? [["yt-dlp", "ffmpeg"]] : [3, 5, "x"];
    return [[path, String(value(...args))]];
  }
  return Object.entries(value as object).flatMap(([key, child]) => texts(child, path ? `${path}.${key}` : key));
}

describe("diccionarios", () => {
  for (const [locale, dictionary] of Object.entries(DICTIONARIES)) {
    it(`${locale}: ningún texto vacío`, () => {
      const empty = texts(dictionary).filter(([, text]) => !text.trim() || text.includes("undefined"));
      expect(empty).toEqual([]);
    });
  }

  it("los errores que llevan enlace a herramientas lo llevan en todos los idiomas", () => {
    for (const code of Object.keys(DICTIONARIES.es.errors) as (keyof typeof DICTIONARIES.es.errors)[]) {
      const withLink = Object.values(DICTIONARIES).map((d) => d.errors[code].includes("%tools%"));
      expect(new Set(withLink).size, code).toBe(1);
    }
  });

  it("traduce los códigos y deja tal cual el resto", () => {
    expect(isErrorCode("noResults")).toBe(true);
    expect(isErrorCode("toString")).toBe(false); // nada heredado de Object cuenta como código
    expect(translateError(DICTIONARIES.ja, "noResults")).toBe("見つかりませんでした。");
    expect(translateError(DICTIONARIES.en, "Conversion failed!")).toBe("Conversion failed!");
  });
});
