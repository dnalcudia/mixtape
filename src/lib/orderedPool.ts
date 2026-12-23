// Trabaja varios elementos a la vez, pero entrega los resultados EN ORDEN.
//
// `work` corre en paralelo (hasta `size` a la vez); `deliver` va de uno en uno, siguiendo la lista. Es una ventana que
// avanza: el elemento i + size no empieza hasta que se ha entregado el i. Así nunca hay más de `size` resultados
// esperando, por larga que sea la lista.
//
// Si un trabajo falla, `deliver` recibe { error } y decide: seguir con los demás o lanzar para pararlo todo.
export type Outcome<R> = { value: R } | { error: unknown };

export async function orderedPool<T, R>(
  items: T[],
  size: number,
  work: (item: T, index: number) => Promise<R>,
  deliver: (outcome: Outcome<R>, item: T, index: number) => Promise<void>,
): Promise<void> {
  const running = new Map<number, Promise<Outcome<R>>>();
  const start = (i: number) => {
    if (i >= items.length) return;
    // El error se guarda como resultado: una promesa rechazada que nadie espera todavía tumbaría el proceso
    running.set(
      i,
      work(items[i], i).then(
        (value) => ({ value }),
        (error: unknown) => ({ error }),
      ),
    );
  };

  for (let i = 0; i < size; i++) start(i);
  try {
    for (let i = 0; i < items.length; i++) {
      const outcome = await running.get(i)!;
      running.delete(i);
      await deliver(outcome, items[i], i);
      start(i + size);
    }
  } finally {
    await Promise.all(running.values()); // al parar a medias, nada queda corriendo por detrás
  }
}
