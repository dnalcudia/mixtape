import { describe, expect, it } from "vitest";
import ja from "./ja";
import { FURIGANA, toRubyParts, WITHOUT_FURIGANA } from "./furigana";

// Todos los textos de ja.ts (las funciones, con datos de ejemplo)
function texts(value: unknown, path = ""): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "function") return [String(value(...(path.endsWith("missingTools") ? [["yt-dlp"]] : [3, 5, "x"])))];
  return Object.entries(value as object).flatMap(([key, child]) => texts(child, `${path}.${key}`));
}
const runs = new Set(texts(ja).flatMap((text) => [...text.matchAll(/\p{Script=Han}+/gu)].map((m) => m[0])));

describe("furigana", () => {
  it("cada grupo de kanji de la interfaz tiene su lectura", () => {
    const missing = [...runs].filter((run) => !FURIGANA[run] && !WITHOUT_FURIGANA.has(run));
    expect(missing).toEqual([]);
  });

  it("el glosario no guarda lecturas que ya no se usan", () => {
    expect(Object.keys(FURIGANA).filter((run) => !runs.has(run))).toEqual([]);
  });

  it("las lecturas son hiragana", () => {
    for (const reading of Object.values(FURIGANA)) expect(reading).toMatch(/^[\p{Script=Hiragana} ]+$/u);
  });

  it("parte el texto en kanji con lectura y el resto tal cual", () => {
    expect(toRubyParts("書き出し先")).toEqual([
      { base: "書", reading: "か" },
      "き",
      { base: "出", reading: "だ" },
      "し",
      { base: "先", reading: "さき" },
    ]);
    expect(toRubyParts("曲順")).toEqual([{ base: "曲順", reading: "きょくじゅん" }]);
  });

  it("deja sin tocar los kanji que no conoce (títulos, nombres) y 分", () => {
    expect(toRubyParts("宇多田ヒカル")).toEqual(["宇多田ヒカル"]);
    expect(toRubyParts("9時間22分")).toEqual(["9", { base: "時間", reading: "じかん" }, "22分"]);
  });
});
