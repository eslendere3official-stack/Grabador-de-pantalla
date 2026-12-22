/**
 * Flujo de grabación visto desde la interfaz: cuándo empieza a contar el
 * tiempo, qué se avisa al usuario y que no se pierdan grabaciones.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Dashboard } from "./dashboard";
import { ScreenRecorder } from "@/core/recorder";
import { getUsedSeconds, saveLicense } from "@/core/usage";

const html = readFileSync(resolve(__dirname, "../../index.html"), "utf-8");
const body = html
  .match(/<body[^>]*>([\s\S]*)<\/body>/i)![1]
  .replace(/<script[\s\S]*?<\/script>/gi, "");

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const flush = (ms = 0): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);

function fakeStream(): MediaStream {
  const track = { stop: vi.fn(), onended: null };
  return {
    getTracks: () => [track],
    getVideoTracks: () => [track],
    getAudioTracks: () => [],
  } as unknown as MediaStream;
}

let getDisplayMedia: ReturnType<typeof vi.fn>;
let getUserMedia: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = body;
  localStorage.clear();
  getDisplayMedia = vi.fn().mockImplementation(async () => fakeStream());
  getUserMedia = vi.fn().mockImplementation(async () => fakeStream());
  vi.stubGlobal("navigator", { mediaDevices: { getDisplayMedia, getUserMedia } });

  class FakeRecorder {
    public state = "recording";
    public onstop: (() => void) | null = null;
    public start = vi.fn();
    public stop(): void {
      this.state = "inactive";
      this.onstop?.();
    }
    static isTypeSupported = (type: string): boolean => type.includes("webm");
  }
  vi.stubGlobal("MediaRecorder", FakeRecorder);

  const canvas = HTMLCanvasElement.prototype as unknown as Record<string, unknown>;
  canvas.captureStream = vi.fn(() => fakeStream());
  canvas.getContext = vi.fn(() => ({ drawImage: vi.fn(), clearRect: vi.fn() }));
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", {
    value: 1920,
    configurable: true,
  });
  Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", {
    value: 1080,
    configurable: true,
  });
  URL.createObjectURL = vi.fn(() => "blob:video");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  ScreenRecorder.getInstance()["cleanup"]();
  (ScreenRecorder.getInstance() as unknown as { eventCallbacks: Set<unknown> })[
    "eventCallbacks"
  ].clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("Flujo de grabación", () => {
  it("no gasta crédito mientras se elige qué compartir", async () => {
    let choose!: (stream: MediaStream) => void;
    getDisplayMedia.mockImplementation(() => new Promise((r) => (choose = r)));
    new Dashboard();

    el("startBtn").click();
    await flush(200_000);
    expect(el("statusBadge").textContent).toBe("Elige qué compartir");

    choose(fakeStream());
    await flush();
    await flush(5000);
    el("stopBtn").click();
    await flush();

    expect(getUsedSeconds()).toBe(5);
  });

  it("detiene la grabación gratuita a los 3 minutos", async () => {
    new Dashboard();
    el("startBtn").click();
    await flush(181_000);

    expect(el("statusBadge").textContent).toBe("Captura finalizada");
    expect(getUsedSeconds()).toBe(180);
  });

  it("vuelve al inicio sin mostrar un error si se cancela el diálogo", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    getDisplayMedia.mockRejectedValue(
      Object.assign(new Error("cancelado"), { name: "NotAllowedError" })
    );
    new Dashboard();
    el("startBtn").click();
    await flush();

    expect(el("modalOverlay").style.display).not.toBe("flex");
    expect(el<HTMLButtonElement>("startBtn").disabled).toBe(false);
    expect(el("statusBadge").textContent).toBe("En espera");
  });

  it("avisa y apaga el micrófono si se deniega el permiso al activarlo", async () => {
    saveLicense({ key: "K", activationId: null, checkedAt: Date.now() });
    getUserMedia.mockRejectedValue(Object.assign(new Error("no"), { name: "NotAllowedError" }));
    new Dashboard();
    el("creatorMode").click();
    el("includeMic").click();
    await flush();

    expect(el<HTMLInputElement>("includeMic").checked).toBe(false);
    expect(el("modalBox").textContent).toContain("Micrófono no disponible");
  });

  it("graba sin micrófono y lo avisa si falla al empezar", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    saveLicense({ key: "K", activationId: null, checkedAt: Date.now() });
    new Dashboard();
    el("creatorMode").click();
    el("includeMic").click();
    el("countdownEnabled").click();
    await flush();

    getUserMedia.mockRejectedValue(new Error("desconectado"));
    el("startBtn").click();
    await flush(2000);
    expect(el("statusBadge").textContent).toContain("Grabando");

    el("stopBtn").click();
    await flush();
    expect(el("modalBox").textContent).toContain("No se pudo usar el micrófono");
    expect(el("actionFooter").style.display).toBe("grid");
  });

  it("no sustituye una grabación sin guardar sin preguntar", async () => {
    new Dashboard();
    el("startBtn").click();
    await flush(2000);
    el("stopBtn").click();
    await flush();

    el("startBtn").click();
    await flush();
    expect(el("modalBox").textContent).toContain("sin guardar");
    expect(getDisplayMedia).toHaveBeenCalledTimes(1);

    el("replaceRecordingBtn").click();
    await flush();
    expect(getDisplayMedia).toHaveBeenCalledTimes(2);
  });
});
