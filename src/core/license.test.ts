/**
 * Activación de Pro con claves de Polar: nadie obtiene Pro sin una clave
 * válida, y un cliente que paga no lo pierde por un fallo de red.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { POLAR } from "@/config/constants";
import { activateLicense, refreshLicense, deactivateLicense, RECHECK_MS } from "@/core/license";
import { getLicense, isPro, saveLicense } from "@/core/usage";

const original = { ...POLAR };
let fetchMock: ReturnType<typeof vi.fn>;

/** Respuesta HTTP simulada. */
const reply = (status: number, body: unknown = {}): Response =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response;

/** Cuerpo JSON de la llamada n. */
const sent = (n: number): Record<string, unknown> => JSON.parse(fetchMock.mock.calls[n][1].body);

beforeEach(() => {
  localStorage.clear();
  Object.assign(POLAR, { checkoutUrl: "https://buy.polar.sh/x", organizationId: "org-1" });
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  Object.assign(POLAR, original);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("activateLicense", () => {
  it("activa Pro con una clave válida y guarda la plaza", async () => {
    fetchMock.mockResolvedValue(reply(200, { id: "act-1" }));
    expect(await activateLicense("  KEY-1 ")).toEqual({ ok: true });
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://api.polar.sh/v1/customer-portal/license-keys/activate"
    );
    expect(sent(0)).toMatchObject({ key: "KEY-1", organization_id: "org-1" });
    expect(getLicense()).toMatchObject({ key: "KEY-1", activationId: "act-1" });
    expect(isPro()).toBe(true);
  });

  it("acepta claves sin límite de dispositivos", async () => {
    fetchMock
      .mockResolvedValueOnce(reply(403))
      .mockResolvedValueOnce(reply(200, { limit_activations: null }));
    expect(await activateLicense("KEY")).toEqual({ ok: true });
    expect(isPro()).toBe(true);
  });

  it("rechaza la clave si ya no quedan dispositivos", async () => {
    fetchMock
      .mockResolvedValueOnce(reply(403))
      .mockResolvedValueOnce(reply(200, { limit_activations: 3 }));
    expect(await activateLicense("KEY")).toEqual({ ok: false, reason: "device-limit" });
    expect(isPro()).toBe(false);
  });

  it.each([
    [404, "invalid"],
    [422, "invalid"],
    [500, "network"],
  ])("no activa Pro con un %i", async (status, reason) => {
    fetchMock.mockResolvedValue(reply(status));
    expect(await activateLicense("KEY")).toEqual({ ok: false, reason });
    expect(isPro()).toBe(false);
  });

  it("no activa Pro sin conexión ni con los pagos sin configurar", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await activateLicense("KEY")).toEqual({ ok: false, reason: "network" });

    fetchMock.mockClear();
    POLAR.checkoutUrl = "";
    expect(await activateLicense("KEY")).toEqual({ ok: false, reason: "invalid" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(isPro()).toBe(false);
  });
});

describe("refreshLicense", () => {
  const old = (): number => Date.now() - RECHECK_MS - 1;

  it("no consulta a Polar si se comprobó hace poco", async () => {
    saveLicense({ key: "K", activationId: "a", checkedAt: Date.now() });
    expect(await refreshLicense()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("renueva la comprobación si la clave sigue vigente", async () => {
    saveLicense({ key: "K", activationId: "a", checkedAt: old() });
    fetchMock.mockResolvedValue(reply(200));
    await refreshLicense();
    expect(sent(0)).toMatchObject({ key: "K", activation_id: "a" });
    expect(Date.now() - getLicense()!.checkedAt).toBeLessThan(1000);
  });

  it("quita Pro si la suscripción terminó", async () => {
    saveLicense({ key: "K", activationId: "a", checkedAt: old() });
    fetchMock.mockResolvedValue(reply(404));
    expect(await refreshLicense()).toBe(true);
    expect(isPro()).toBe(false);
  });

  it("mantiene Pro si Polar no responde", async () => {
    saveLicense({ key: "K", activationId: "a", checkedAt: old() });
    fetchMock.mockResolvedValueOnce(reply(503)).mockRejectedValueOnce(new TypeError("red"));
    await refreshLicense();
    await refreshLicense();
    expect(isPro()).toBe(true);
  });
});

describe("deactivateLicense", () => {
  it("libera la plaza y quita Pro", async () => {
    saveLicense({ key: "K", activationId: "a", checkedAt: Date.now() });
    fetchMock.mockResolvedValue(reply(204));
    expect(await deactivateLicense()).toBe(true);
    expect(isPro()).toBe(false);
  });

  it("conserva la licencia si no pudo liberar la plaza", async () => {
    saveLicense({ key: "K", activationId: "a", checkedAt: Date.now() });
    fetchMock.mockRejectedValue(new TypeError("red"));
    expect(await deactivateLicense()).toBe(false);
    expect(isPro()).toBe(true);
  });
});
