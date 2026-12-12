import { describe, expect, it } from "vitest";
import { isLocale, pickLocale } from "./locale";

describe("pickLocale", () => {
  it("usa el idioma preferido del navegador si lo tenemos", () => {
    expect(pickLocale("ja-JP,ja;q=0.9,en-US;q=0.8,en;q=0.7")).toBe("ja");
    expect(pickLocale("en-US,en;q=0.9")).toBe("en");
    expect(pickLocale("es-MX,es;q=0.9,en;q=0.8")).toBe("es");
  });

  it("salta los idiomas que no tenemos y sigue por orden", () => {
    expect(pickLocale("fr-FR,fr;q=0.9,ja;q=0.5")).toBe("ja");
  });

  it("respeta los pesos q aunque vengan desordenados", () => {
    expect(pickLocale("en;q=0.3,ja;q=0.8")).toBe("ja");
    expect(pickLocale("ja;q=0,en")).toBe("en"); // q=0 significa "no lo quiero"
  });

  it("sin nada que encaje, español", () => {
    expect(pickLocale("fr-FR,de;q=0.8")).toBe("es");
    expect(pickLocale("")).toBe("es");
    expect(pickLocale(null)).toBe("es");
    expect(pickLocale("*")).toBe("es");
  });
});

describe("isLocale", () => {
  it("solo acepta los tres idiomas", () => {
    expect(isLocale("ja")).toBe(true);
    expect(isLocale("fr")).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });
});
