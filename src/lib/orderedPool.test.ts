import { describe, expect, it } from "vitest";
import { orderedPool } from "./orderedPool";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("orderedPool", () => {
  it("entrega en orden aunque terminen desordenados, sin pasar del límite a la vez", async () => {
    let now = 0;
    let max = 0;
    const delivered: number[] = [];
    await orderedPool(
      [20, 1, 10, 1, 5, 1],
      3,
      async (ms, i) => {
        max = Math.max(max, ++now);
        await wait(ms);
        now--;
        return i;
      },
      async (outcome) => {
        if ("value" in outcome) delivered.push(outcome.value);
      },
    );
    expect(delivered).toEqual([0, 1, 2, 3, 4, 5]);
    expect(max).toBe(3);
  });

  it("un fallo llega como error y los demás siguen", async () => {
    const log: string[] = [];
    await orderedPool(
      ["a", "mal", "c"],
      2,
      async (item) => {
        if (item === "mal") throw new Error("roto");
        return item;
      },
      async (outcome, item) => {
        log.push("error" in outcome ? `falló ${item}` : outcome.value);
      },
    );
    expect(log).toEqual(["a", "falló mal", "c"]);
  });

  it("si deliver lanza, no empieza nada más y espera a lo que estaba en marcha", async () => {
    const started: number[] = [];
    let finished = 0;
    const run = orderedPool(
      [0, 1, 2, 3, 4],
      2,
      async (n) => {
        started.push(n);
        await wait(5);
        finished++;
      },
      async () => {
        throw new Error("para");
      },
    );
    await expect(run).rejects.toThrow("para");
    expect(started).toEqual([0, 1]);
    expect(finished).toBe(2);
  });

  it("lista vacía", async () => {
    await expect(orderedPool([], 4, async () => 1, async () => {})).resolves.toBeUndefined();
  });
});
