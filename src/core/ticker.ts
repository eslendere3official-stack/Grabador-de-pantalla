/**
 * Reloj del bucle de dibujo de SCREENREC.
 *
 * `requestAnimationFrame` se detiene por completo cuando la pestaña queda
 * oculta, y los temporizadores de la página se ralentizan. Grabar otra pestaña
 * deja la app justo en ese estado, así que el vídeo se congelaba. Los
 * temporizadores de un Web Worker no sufren esa limitación.
 *
 * El Worker espera a que se confirme cada paso antes de enviar el siguiente: si
 * pintar tarda más que el intervalo (4K en un equipo modesto), se saltan
 * fotogramas en vez de acumular avisos hasta bloquear la página.
 */

const WORKER_SOURCE = `
  let busy = false;
  onmessage = (event) => {
    if (event.data === "done") {
      busy = false;
      return;
    }
    setInterval(() => {
      if (busy) return;
      busy = true;
      postMessage(0);
    }, event.data);
  };
`;

/**
 * Llama a `onTick` de forma periódica, también con la pestaña oculta.
 * @param {number} fps - Llamadas por segundo.
 * @param {() => void} onTick - Función a ejecutar en cada paso.
 * @returns {() => void} Función que detiene el reloj.
 */
export function startTicker(fps: number, onTick: () => void): () => void {
  const intervalMs = 1000 / fps;
  let stopped = false;
  let worker: Worker | null = null;
  let fallbackTimer: ReturnType<typeof setInterval> | null = null;

  const tick = (): void => {
    if (!stopped) onTick();
  };

  // Sin Worker (o si una política de seguridad lo bloquea) se usa un
  // temporizador normal: va más lento en segundo plano, pero no se detiene.
  const useFallback = (): void => {
    worker?.terminate();
    worker = null;
    if (!stopped && fallbackTimer === null) fallbackTimer = setInterval(tick, intervalMs);
  };

  try {
    const url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: "text/javascript" }));
    try {
      worker = new Worker(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    worker.onmessage = () => {
      try {
        tick();
      } finally {
        worker?.postMessage("done");
      }
    };
    worker.onerror = useFallback;
    worker.postMessage(intervalMs);
  } catch {
    useFallback();
  }

  return () => {
    stopped = true;
    worker?.terminate();
    if (fallbackTimer !== null) clearInterval(fallbackTimer);
  };
}
