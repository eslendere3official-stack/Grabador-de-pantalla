/**
 * Flujo de grabación visto desde la interfaz: cuándo empieza a contar el
 * tiempo, qué se avisa al usuario y que no se pierdan grabaciones.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Dashboard } from "./dashboard";
import { library } from "@/core/library";
import { ScreenRecorder } from "@/core/recorder";
import { getUsedSeconds, saveLicense } from "@/core/usage";

const html = readFileSync(resolve(__dirname, "../../index.html"), "utf-8");
const body = html
  .match(/<body[^>]*>([\s\S]*)<\/body>/i)![1]
  .replace(/<script[\s\S]*?<\/script>/gi, "");

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const flush = (ms = 0): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);

function fakeStream(withAudio = false): MediaStream {
  const track = { stop: vi.fn(), onended: null, readyState: "live" };
  return {
    getTracks: () => [track],
    getVideoTracks: () => [track],
    getAudioTracks: () => (withAudio ? [track] : []),
    addTrack: vi.fn(),
  } as unknown as MediaStream;
}

let getDisplayMedia: ReturnType<typeof vi.fn>;
let recorders: { state: string }[] = [];
let getUserMedia: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = body;
  localStorage.clear();
  getDisplayMedia = vi.fn().mockImplementation(async () => fakeStream());
  getUserMedia = vi.fn().mockImplementation(async () => fakeStream());
  vi.stubGlobal("navigator", { mediaDevices: { getDisplayMedia, getUserMedia } });

  recorders = [];
  class FakeRecorder {
    constructor() {
      recorders.push(this);
    }
    public state = "recording";
    public onstop: (() => void) | null = null;
    public start = vi.fn();
    public pause(): void {
      this.state = "paused";
    }
    public resume(): void {
      this.state = "recording";
    }
    public stop(): void {
      this.state = "inactive";
      this.onstop?.();
    }
    static isTypeSupported = (type: string): boolean => type.includes("webm");
  }
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  vi.stubGlobal(
    "MediaStream",
    class {
      getAudioTracks = (): unknown[] => [];
      getVideoTracks = (): unknown[] => [];
      addTrack = vi.fn();
    }
  );

  const canvas = HTMLCanvasElement.prototype as unknown as Record<string, unknown>;
  canvas.captureStream = vi.fn(() => fakeStream());
  canvas.getContext = vi.fn(() => ({
    drawImage: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    arc: vi.fn(),
    clip: vi.fn(),
    stroke: vi.fn(),
    createRadialGradient: () => ({ addColorStop: vi.fn() }),
  }));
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

  it("la pausa no cuenta en la duración ni gasta crédito", async () => {
    new Dashboard();
    el("startBtn").click();
    await flush();
    await flush(5000);

    el("pauseBtn").click();
    expect(recorders[0].state).toBe("paused");
    expect(el("statusBadge").textContent).toBe("En pausa");
    expect(el("pauseBtn").textContent).toContain("Reanudar");
    await flush(60_000);
    expect(el("recTimer").textContent).toBe("00:00:05");

    el("pauseBtn").click();
    expect(recorders[0].state).toBe("recording");
    await flush(3000);
    el("stopBtn").click();
    await flush();

    expect(getUsedSeconds()).toBe(8);
    expect(el("completionMeta").textContent).toContain("00:08");
  });

  it("se puede finalizar estando en pausa", async () => {
    new Dashboard();
    el("startBtn").click();
    await flush();
    await flush(4000);
    el("pauseBtn").click();
    await flush(10_000);
    el("stopBtn").click();
    await flush();

    expect(el("stageCard").dataset.stage).toBe("done");
    expect(getUsedSeconds()).toBe(4);
  });

  it("propone al navegador la fuente elegida", async () => {
    new Dashboard();
    el("surface-window").click();
    el("startBtn").click();
    await flush();

    expect(getDisplayMedia.mock.calls[0][0].video).toMatchObject({ displaySurface: "window" });
  });

  it("al terminar muestra el resumen y deja ver el vídeo", async () => {
    getDisplayMedia.mockImplementation(async () => fakeStream(true));
    new Dashboard();
    el("startBtn").click();
    await flush();
    await flush(2000);
    el("stopBtn").click();
    await flush();

    expect(el("completion").style.display).not.toBe("none");
    el("viewBtn").click();
    expect(el("completion").style.display).toBe("none");
  });

  it("la cámara es Pro y no se enciende en el plan gratuito", async () => {
    new Dashboard();
    el("webcamOverlay").click();
    await flush();

    expect(el<HTMLInputElement>("webcamOverlay").checked).toBe(false);
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(el("modalOverlay").style.display).toBe("flex");
  });

  describe("con cámara", () => {
    const camera = (): MediaStream => {
      const stream = fakeStream() as MediaStream & { clone: () => MediaStream };
      stream.clone = vi.fn(() => fakeStream());
      return stream;
    };

    beforeEach(() => {
      saveLicense({ key: "K", activationId: null, checkedAt: Date.now() });
      getUserMedia.mockImplementation(async () => camera());
      new Dashboard();
    });

    it("se ve antes de grabar y se graba sin volver a abrirla", async () => {
      el("webcamOverlay").click();
      await flush();
      expect(el("cameraPreview").style.display).toBe("block");

      el("startBtn").click();
      await flush(1000);
      expect(el("cameraPreview").style.display).toBe("none");
      expect(getUserMedia).toHaveBeenCalledTimes(1);
    });

    it("vuelve a verse al terminar, hasta que se reproduce el vídeo", async () => {
      el("webcamOverlay").click();
      await flush();
      el("startBtn").click();
      await flush(2000);
      el("stopBtn").click();
      await flush();
      expect(el("cameraPreview").style.display).toBe("block");

      el("viewBtn").click();
      expect(el("cameraPreview").style.display).toBe("none");
    });

    it("avisa mientras se enciende y no la abre dos veces", async () => {
      let open!: (stream: MediaStream) => void;
      getUserMedia.mockImplementation(() => new Promise((r) => (open = r)));
      el("webcamOverlay").click();
      expect(el("webcamStatus").textContent).toContain("Encendiendo");
      document.querySelector<HTMLElement>('[data-view="dashboard"]')!.click();
      expect(getUserMedia).toHaveBeenCalledTimes(1);

      open(camera());
      await flush();
      expect(el("webcamStatus").textContent).toBe("");
      expect(el("cameraPreview").style.display).toBe("block");
    });

    it("pide 30 FPS a la cámara", async () => {
      el("webcamOverlay").click();
      await flush();
      expect(getUserMedia.mock.calls[0][0].video.frameRate).toEqual({ ideal: 30 });
    });
  });

  it("graba con el micrófono elegido", async () => {
    const devices = ["a", "b"].map((id) => ({ kind: "audioinput", deviceId: id, label: id }));
    vi.stubGlobal("navigator", {
      mediaDevices: { getDisplayMedia, getUserMedia, enumerateDevices: async () => devices },
    });
    new Dashboard();
    el("includeMic").click();
    await flush();
    const select = el<HTMLSelectElement>("micDeviceSelect");
    expect(select.options.length).toBe(3);
    select.value = "b";
    select.dispatchEvent(new Event("change"));
    await flush();
    getUserMedia.mockClear();

    el("startBtn").click();
    await flush(1000);
    expect(getUserMedia.mock.calls[0][0].audio).toMatchObject({ deviceId: { ideal: "b" } });
  });

  it("detiene la grabación gratuita a los 3 minutos", async () => {
    new Dashboard();
    el("startBtn").click();
    await flush(181_000);

    expect(el("statusBadge").textContent).toBe("Grabación completada");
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
    expect(el("statusBadge").textContent).toBe("Listo");
  });

  it("avisa y apaga el micrófono si se deniega el permiso al activarlo", async () => {
    getUserMedia.mockRejectedValue(Object.assign(new Error("no"), { name: "NotAllowedError" }));
    new Dashboard();
    el("includeMic").click();
    await flush();

    expect(el<HTMLInputElement>("includeMic").checked).toBe(false);
    expect(el("modalBox").textContent).toContain("Micrófono no disponible");
  });

  it("graba sin micrófono y lo avisa si falla al empezar", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    new Dashboard();
    el("includeMic").click();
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

  it("permite narrar con el micrófono en el plan gratuito", async () => {
    new Dashboard();
    el("includeMic").click();
    await flush();
    getUserMedia.mockClear();
    getUserMedia.mockImplementation(async () => fakeStream(true));

    el("startBtn").click();
    await flush(1000);

    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(el("audioPill").textContent).toBe("Solo voz");
    expect(el("modalOverlay").style.display).not.toBe("flex");
  });

  it("avisa si el vídeo no lleva el audio del sistema que se pidió", async () => {
    new Dashboard();
    el("startBtn").click();
    await flush(2000);
    expect(el("audioPill").textContent).toBe("Sin audio");

    el("stopBtn").click();
    await flush();
    expect(el("modalBox").textContent).toContain("no incluye el audio del sistema");
  });

  it("no avisa si el audio del sistema se compartió o está apagado", async () => {
    getDisplayMedia.mockImplementation(async () => fakeStream(true));
    new Dashboard();
    el("startBtn").click();
    await flush(2000);
    expect(el("audioPill").textContent).toBe("Con audio");
    el("stopBtn").click();
    await flush();
    expect(el("modalOverlay").style.display).not.toBe("flex");

    el("downloadLink").dispatchEvent(new Event("click"));
    getDisplayMedia.mockImplementation(async () => fakeStream());
    el("recordAudio").click();
    el("startBtn").click();
    await flush(2000);
    el("stopBtn").click();
    await flush();
    expect(el("modalOverlay").style.display).not.toBe("flex");
  });

  it("no ofrece el audio del sistema donde el navegador no puede capturarlo", async () => {
    vi.stubGlobal("navigator", {
      mediaDevices: {
        getDisplayMedia,
        getUserMedia,
        getSupportedConstraints: () => ({ width: true }),
      },
    });
    new Dashboard();
    const toggle = el<HTMLInputElement>("recordAudio");
    expect(toggle.checked).toBe(false);

    el("startBtn").click();
    await flush(2000);
    el("stopBtn").click();
    await flush();
    expect(toggle.disabled).toBe(true);
    expect(el("modalOverlay").style.display).not.toBe("flex");
  });

  describe("cuenta atrás", () => {
    const startWithCountdown = async (): Promise<void> => {
      saveLicense({ key: "K", activationId: null, checkedAt: Date.now() });
      new Dashboard();
      el("creatorMode").click();
      el("startBtn").click();
      await flush();
    };

    it("empieza después de elegir qué compartir y antes de grabar", async () => {
      let choose!: (stream: MediaStream) => void;
      getDisplayMedia.mockImplementation(() => new Promise((r) => (choose = r)));
      await startWithCountdown();
      expect(getDisplayMedia).toHaveBeenCalledTimes(1);
      expect(el("countdownOverlay").style.display).toBe("none");

      choose(fakeStream());
      await flush(100);
      expect(el("countdownOverlay").style.display).toBe("flex");
      expect(el("statusBadge").textContent).toBe("Prepárate");

      await flush(3000);
      expect(el("countdownOverlay").style.display).toBe("none");
      expect(el("statusBadge").textContent).toContain("Grabando");
    });

    it("vuelve al inicio si se deja de compartir durante la cuenta", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      const stream = fakeStream();
      getDisplayMedia.mockResolvedValue(stream);
      await startWithCountdown();
      (stream.getVideoTracks()[0] as { readyState: string }).readyState = "ended";
      await flush(3100);

      expect(el("statusBadge").textContent).toBe("Listo");
      expect(el<HTMLButtonElement>("startBtn").disabled).toBe(false);
    });
  });

  it("pide confirmación antes de descartar una grabación sin guardar", async () => {
    getDisplayMedia.mockImplementation(async () => fakeStream(true));
    new Dashboard();
    el("startBtn").click();
    await flush(2000);
    el("stopBtn").click();
    await flush();

    el("discardBtn").click();
    expect(el("modalBox").textContent).toContain("no se podrá");
    el("cancelDiscardBtn").click();
    expect(el("actionFooter").style.display).toBe("grid");

    el("discardBtn").click();
    el("confirmDiscardBtn").click();
    expect(el("actionFooter").style.display).toBe("none");
  });

  it("descarta sin preguntar si ya se descargó", async () => {
    getDisplayMedia.mockImplementation(async () => fakeStream(true));
    new Dashboard();
    el("startBtn").click();
    await flush(2000);
    el("stopBtn").click();
    await flush();

    el("downloadLink").dispatchEvent(new Event("click"));
    el("discardBtn").click();
    expect(el("actionFooter").style.display).toBe("none");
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

describe("Biblioteca", () => {
  it("recupera el nombre anterior si se renombra con uno vacío", async () => {
    await library.add({ filename: "demo.mp4", blob: new Blob(["x"]), durationSeconds: 3 });
    new Dashboard();
    document.querySelector<HTMLElement>('[data-view="library"]')!.click();
    document.querySelector<HTMLElement>('[data-action="rename"]')!.click();

    const input = document.querySelector<HTMLInputElement>(".gallery-name-input")!;
    input.value = "  ";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    await flush();

    expect(document.querySelector(".gallery-name-input")).toBeNull();
    expect(document.querySelector(".gallery-name")!.textContent).toBe("demo.mp4");
    await library.clear();
  });
});
