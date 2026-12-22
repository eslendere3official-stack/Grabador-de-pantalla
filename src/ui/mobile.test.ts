/**
 * Comportamiento en móviles.
 *
 * SCREENREC graba desde el ordenador. En un móvil se muestra una sola pantalla
 * para enviarse el enlace, también con "ver como ordenador", sin bloquear a los
 * portátiles con pantalla táctil.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const HTML_PATH = resolve(__dirname, "../../index.html");

const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 15; SM-A366B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";

/**
 * Extrae el contenido del <body> del index.html real.
 * @returns {string} HTML interno del body sin scripts.
 */
function loadBodyMarkup(): string {
  const html = readFileSync(HTML_PATH, "utf-8");
  const match = html.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  if (!match) throw new Error("No se encontró el <body> en index.html");
  return match[1].replace(/<script[\s\S]*?<\/script>/gi, "");
}

const LINUX_UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36";
const MAC_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15";
const WINDOWS_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36";

interface Device {
  userAgent: string;
  mobile?: boolean;
  touch?: boolean;
  /** El dedo es la forma principal de manejarlo. */
  coarse?: boolean;
  capture?: boolean;
}

/**
 * Simula un dispositivo concreto.
 * @param {Device} device - Cómo se identifica y qué admite.
 * @param {object} [extra] - Otras funciones del navegador.
 */
function stubDevice(device: Device, extra: object = {}): void {
  vi.stubGlobal("navigator", {
    userAgent: device.userAgent,
    ...(device.mobile === undefined ? {} : { userAgentData: { mobile: device.mobile } }),
    maxTouchPoints: device.touch ? 5 : 0,
    mediaDevices: device.capture ? { getDisplayMedia: vi.fn() } : {},
    ...extra,
  });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(pointer: coarse)" && !!device.coarse,
  }));
}

const ANDROID: Device = { userAgent: ANDROID_UA, mobile: true, touch: true, coarse: true };

const open = async (): Promise<void> => {
  const { Dashboard } = await import("./dashboard");
  new Dashboard();
};
const isShown = (id: string): boolean => document.getElementById(id)!.style.display !== "none";

beforeEach(() => {
  document.body.innerHTML = loadBodyMarkup();
  localStorage.clear();
  vi.stubGlobal("MediaRecorder", {
    isTypeSupported: (type: string) => type.includes("webm"),
  });
  (HTMLCanvasElement.prototype as unknown as { captureStream?: unknown }).captureStream = vi.fn();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
  vi.resetModules();
});

describe("Dispositivos que no pueden grabar", () => {
  const devices: [string, Device][] = [
    ["Android", ANDROID],
    ["Android que ofrece la captura pero la rechaza", { ...ANDROID, capture: true }],
    [
      "Android con «ver como ordenador»",
      { userAgent: LINUX_UA, mobile: false, touch: true, coarse: true },
    ],
    [
      "iPhone o iPad con «ver como ordenador»",
      { userAgent: MAC_UA, touch: true, coarse: true, capture: true },
    ],
  ];

  it.each(devices)(
    "%s: muestra solo la pantalla para seguir en el ordenador",
    async (_, device) => {
      stubDevice(device);
      await open();

      expect(isShown("app")).toBe(false);
      expect(isShown("deviceScreen")).toBe(true);
      expect(document.querySelector(".device-title")!.textContent).toBe("Graba desde tu ordenador");
    }
  );

  it("un ordenador con un navegador antiguo recibe otra explicación", async () => {
    stubDevice({ userAgent: WINDOWS_UA, mobile: false });
    await open();

    expect(isShown("app")).toBe(false);
    expect(document.querySelector(".device-title")!.textContent).toMatch(/navegador no puede/);
  });
});

describe("Ordenadores que pueden grabar", () => {
  it.each<[string, Device]>([
    ["sin pantalla táctil", { userAgent: WINDOWS_UA, mobile: false, capture: true }],
    ["portátil táctil", { userAgent: WINDOWS_UA, mobile: false, touch: true, capture: true }],
    [
      "convertible usado como tableta",
      { userAgent: WINDOWS_UA, mobile: false, touch: true, coarse: true, capture: true },
    ],
    ["Mac", { userAgent: MAC_UA, capture: true }],
  ])("%s: abre el grabador", async (_, device) => {
    stubDevice(device);
    await open();

    expect(isShown("app")).toBe(true);
    expect(isShown("deviceScreen")).toBe(false);
    expect((document.getElementById("startBtn") as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("Enviarse el enlace", () => {
  it("abre el menú de compartir del móvil", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    stubDevice(ANDROID, { share });
    await open();
    document.getElementById("deviceShareBtn")!.click();

    expect(share).toHaveBeenCalledWith({
      title: "SCREENREC",
      url: location.origin + location.pathname,
    });
  });

  it("sin menú de compartir, solo ofrece copiar", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubDevice(ANDROID, { clipboard: { writeText } });
    await open();
    expect(document.getElementById("deviceShareBtn")).toBeNull();

    document.getElementById("deviceCopyBtn")!.click();
    await vi.waitFor(() =>
      expect(document.getElementById("deviceCopyBtn")!.textContent).toContain("Enlace copiado")
    );
  });

  it("si no se puede copiar, muestra el enlace", async () => {
    stubDevice(ANDROID);
    await open();
    document.getElementById("deviceCopyBtn")!.click();
    await vi.waitFor(() =>
      expect(document.getElementById("deviceLink")!.textContent).toBe(
        location.origin + location.pathname
      )
    );
  });
});

describe("Tamaño con «ver como ordenador»", () => {
  it("agranda solo cuando el móvil encoge la página", async () => {
    const { getFitScale } = await import("./device-screen");
    expect(getFitScale(412, 840, 412, 915)).toBe(1);
    expect(getFitScale(980, 1900, 412, 915)).toBeCloseTo(2.38, 2);
    // iPhone girado: la pantalla sigue diciendo 390 de ancho.
    expect(getFitScale(844, 340, 390, 844)).toBe(1);
    expect(getFitScale(0, 0, 0, 0)).toBe(1);
  });
});
