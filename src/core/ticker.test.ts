/**
 * El bucle de dibujo no puede depender de que la pestaña esté visible: al
 * grabar otra pestaña, la de la app queda oculta y el vídeo se congelaba.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { startTicker } from "@/core/ticker";

class FakeWorker {
  public static last: FakeWorker;
  public onmessage: (() => void) | null = null;
  public onerror: (() => void) | null = null;
  public postMessage = vi.fn();
  public terminate = vi.fn();
  constructor() {
    FakeWorker.last = this;
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  URL.createObjectURL = vi.fn(() => "blob:ticker");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("startTicker", () => {
  it("usa un Worker y no requestAnimationFrame, que se detiene en pestañas ocultas", () => {
    const raf = vi.fn();
    vi.stubGlobal("requestAnimationFrame", raf);
    vi.stubGlobal("Worker", FakeWorker);
    const onTick = vi.fn();

    const stop = startTicker(50, onTick);
    expect(FakeWorker.last.postMessage).toHaveBeenCalledWith(20);
    FakeWorker.last.onmessage!();
    FakeWorker.last.onmessage!();
    expect(onTick).toHaveBeenCalledTimes(2);
    expect(raf).not.toHaveBeenCalled();
    // Cada paso se confirma para que el Worker no acumule avisos.
    expect(FakeWorker.last.postMessage.mock.calls.filter(([m]) => m === "done")).toHaveLength(2);

    // Un mensaje que ya estaba en camino no debe pintar tras detenerse.
    stop();
    FakeWorker.last.onmessage!();
    expect(onTick).toHaveBeenCalledTimes(2);
    expect(FakeWorker.last.terminate).toHaveBeenCalled();
  });

  it("sigue funcionando si el Worker no existe o está bloqueado", () => {
    vi.stubGlobal("Worker", undefined);
    const sinWorker = vi.fn();
    const stop = startTicker(50, sinWorker);
    vi.advanceTimersByTime(100);
    expect(sinWorker).toHaveBeenCalledTimes(5);
    stop();
    vi.advanceTimersByTime(100);
    expect(sinWorker).toHaveBeenCalledTimes(5);

    vi.stubGlobal("Worker", FakeWorker);
    const bloqueado = vi.fn();
    const stopBloqueado = startTicker(50, bloqueado);
    FakeWorker.last.onerror!();
    vi.advanceTimersByTime(100);
    expect(bloqueado).toHaveBeenCalledTimes(5);
    stopBloqueado();
  });
});
