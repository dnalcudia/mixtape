import { describe, expect, it } from "vitest";
import {
  camelotRank,
  compatible,
  compatibleTransitions,
  harmonicOrder,
  keyDistance,
  keyName,
  parseCamelot,
  toCamelot,
  wheelOrder,
} from "./camelot";

describe("toCamelot", () => {
  it("convierte las tonalidades mayores", () => {
    expect(toCamelot("C", "major")).toBe("8B");
    expect(toCamelot("G", "major")).toBe("9B");
    expect(toCamelot("F", "major")).toBe("7B");
    expect(toCamelot("B", "major")).toBe("1B");
    expect(toCamelot("E", "major")).toBe("12B");
  });

  it("convierte las menores (mismo número que su relativa mayor)", () => {
    expect(toCamelot("A", "minor")).toBe("8A");
    expect(toCamelot("E", "minor")).toBe("9A");
    expect(toCamelot("D", "minor")).toBe("7A");
    expect(toCamelot("G#", "minor")).toBe("1A");
    expect(toCamelot("C#", "minor")).toBe("12A");
  });

  it("acepta sostenidos y bemoles por igual", () => {
    expect(toCamelot("Eb", "major")).toBe(toCamelot("D#", "major"));
    expect(toCamelot("Bb", "minor")).toBe("3A");
  });

  it("rechaza lo que no reconoce", () => {
    expect(toCamelot("H", "major")).toBeNull();
    expect(toCamelot("C", "dorian")).toBeNull();
  });
});

describe("parseCamelot y keyName", () => {
  it("valida el formato", () => {
    expect(parseCamelot("12B")).toEqual({ number: 12, letter: "B" });
    expect(parseCamelot("13A")).toBeNull();
    expect(parseCamelot("0A")).toBeNull();
    expect(parseCamelot("8C")).toBeNull();
    expect(parseCamelot(null)).toBeNull();
  });

  it("da el nombre en español, ida y vuelta con toCamelot", () => {
    expect(keyName("8A")).toBe("la menor");
    expect(keyName("8B")).toBe("do mayor");
    expect(keyName("4A")).toBe("fa menor");
    expect(keyName("6B")).toBe("si♭ mayor");
  });

  it("también en inglés y japonés", () => {
    expect(keyName("8A", "en")).toBe("A minor");
    expect(keyName("8B", "en")).toBe("C major");
    expect(keyName("8A", "ja")).toBe("イ短調");
    expect(keyName("8B", "ja")).toBe("ハ長調");
    expect(keyName("11A", "ja")).toBe("嬰ヘ短調");
    expect(keyName("6B", "ja")).toBe("変ロ長調");
  });
});

describe("compatibilidad", () => {
  it("mismo código, vecinos con la misma letra y la relativa combinan", () => {
    expect(compatible("8A", "8A")).toBe(true);
    expect(compatible("8A", "9A")).toBe(true);
    expect(compatible("8A", "7A")).toBe(true);
    expect(compatible("8A", "8B")).toBe(true);
  });

  it("el reloj da la vuelta: 12 y 1 son vecinos", () => {
    expect(keyDistance("12B", "1B")).toBe(1);
  });

  it("los saltos lejanos no combinan", () => {
    expect(compatible("8A", "10A")).toBe(false);
    expect(compatible("8A", "9B")).toBe(false);
    expect(keyDistance("1A", "7B")).toBe(7);
  });

  it("ordena la columna por la rueda", () => {
    expect(camelotRank("1A")).toBeLessThan(camelotRank("1B")!);
    expect(camelotRank("1B")).toBeLessThan(camelotRank("2A")!);
    expect(camelotRank("x")).toBeNull();
  });
});

describe("harmonicOrder", () => {
  const t = (id: string, key: string | null, bpm: number | null = 120) => ({ id, musicalKey: key, bpm });

  it("encadena tonalidades compatibles", () => {
    const tracks = [t("a", "8A"), t("b", "3B"), t("c", "9A"), t("d", "2B"), t("e", "10A"), t("f", "3A")];
    const ordered = harmonicOrder(tracks);
    expect(ordered).toHaveLength(6);
    const { compatible: ok, total } = compatibleTransitions(ordered);
    // 8A-9A-10A por un lado y 2B-3B-3A por otro: solo un salto entre los dos grupos
    expect(total).toBe(5);
    expect(ok).toBe(4);
  });

  it("deja al final, en su orden, las que no tienen tonalidad", () => {
    const ordered = harmonicOrder([t("x", null), t("a", "8A"), t("y", null), t("b", "9A"), t("c", "8B")]);
    expect(ordered.slice(-2).map((o) => o.id)).toEqual(["x", "y"]);
  });

  it("a igual tonalidad, junta los tempos parecidos", () => {
    const ordered = harmonicOrder([t("lenta", "8A", 80), t("rapida", "8A", 150), t("media", "8A", 82)]);
    const ids = ordered.map((o) => o.id);
    expect(Math.abs(ids.indexOf("lenta") - ids.indexOf("media"))).toBe(1);
  });

  it("no pierde ni repite canciones con listas grandes", () => {
    const keys = Array.from({ length: 300 }, (_, i) => t(String(i), `${(i * 5) % 12 + 1}${i % 2 ? "A" : "B"}`, 80 + (i % 60)));
    const ordered = harmonicOrder(keys);
    expect(new Set(ordered.map((o) => o.id)).size).toBe(300);
    // Con 300 canciones hay de sobra para que casi todos los cambios combinen
    const { compatible: ok, total } = compatibleTransitions(ordered);
    expect(ok / total).toBeGreaterThan(0.95);
  });
});

describe("wheelOrder", () => {
  const t = (id: string, key: string | null, bpm: number | null = 120) => ({ id, musicalKey: key, bpm });

  it("recorre la rueda en zigzag, una hora tras otra", () => {
    const ordered = wheelOrder([t("c", "2A"), t("a", "1A"), t("d", "3A"), t("b", "2B"), t("e", "1B")]);
    expect(ordered.map((o) => o.musicalKey)).toEqual(["1A", "1B", "2B", "2A", "3A"]);
    expect(compatibleTransitions(ordered)).toEqual({ compatible: 4, total: 4 });
  });

  it("empieza después del hueco más grande para no saltar a mitad", () => {
    // Hay 11-12 y 1-2: el recorrido bueno es 11A → 12A → 1A → 2A (cruza de 12 a 1), no 1A … 12A
    const ordered = wheelOrder([t("a", "1A"), t("b", "2A"), t("c", "11A"), t("d", "12A")]);
    expect(ordered.map((o) => o.musicalKey)).toEqual(["11A", "12A", "1A", "2A"]);
  });

  it("dentro de una tonalidad ordena el BPM en serpiente", () => {
    const ordered = wheelOrder([t("a", "1A", 100), t("b", "1A", 90), t("c", "1B", 80), t("d", "1B", 130)]);
    // 1A sube (90, 100) y 1B baja (130, 80): de 100 se pasa a 130, no de 100 a 80
    expect(ordered.map((o) => o.bpm)).toEqual([90, 100, 130, 80]);
  });

  it("deja al final las que no tienen tonalidad y no pierde ninguna", () => {
    const ordered = wheelOrder([t("x", null), t("a", "5B"), t("b", "9A")]);
    expect(ordered.map((o) => o.id).sort()).toEqual(["a", "b", "x"]);
    expect(ordered.at(-1)!.id).toBe("x");
  });
});
