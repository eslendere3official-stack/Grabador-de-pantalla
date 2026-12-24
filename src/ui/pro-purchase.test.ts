/**
 * Compra y activación de Pro vistas desde la interfaz.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Dashboard } from "./dashboard";
import { POLAR } from "@/config/constants";
import { isPro, saveLicense } from "@/core/usage";

const html = readFileSync(resolve(__dirname, "../../index.html"), "utf-8");
const body = html
  .match(/<body[^>]*>([\s\S]*)<\/body>/i)![1]
  .replace(/<script[\s\S]*?<\/script>/gi, "");
const original = { ...POLAR };
const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const settle = (): Promise<unknown> => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  document.body.innerHTML = body;
  localStorage.clear();
  Object.assign(POLAR, { checkoutUrl: "https://buy.polar.sh/x", organizationId: "org-1" });
  vi.stubGlobal("navigator", { mediaDevices: { getDisplayMedia: vi.fn() } });
  vi.stubGlobal("MediaRecorder", { isTypeSupported: () => true });
  (HTMLCanvasElement.prototype as unknown as { captureStream?: unknown }).captureStream = vi.fn();
});

afterEach(() => {
  Object.assign(POLAR, original);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("Compra de Pro", () => {
  it("sin pagos configurados anuncia Pro como próximo y no deja activarlo", () => {
    POLAR.checkoutUrl = "";
    new Dashboard();
    el("upgradeBtn").click();

    expect(el("modalBox").textContent).toContain("Muy pronto");
    expect(el("modalBox").textContent).not.toContain("€");
    expect(el("modalCheckoutBtn")).toBeNull();
    expect(el("modalLicenseBtn")).toBeNull();
  });

  it("abre el pago y activa Pro al pegar la clave", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: "act" }) })
    );
    new Dashboard();
    el("upgradeBtn").click();
    el("modalCheckoutBtn").click();
    expect(open).toHaveBeenCalledWith("https://buy.polar.sh/x", "_blank", "noopener");

    el<HTMLInputElement>("licenseKey").value = "KEY-1";
    el("licenseActivateBtn").click();
    await settle();

    expect(isPro()).toBe(true);
    expect(el("modalBox").textContent).toContain("Pro activado");
    expect(el("userName").textContent).toBe("Cuenta Pro");
    expect(el("upgradeBtn").style.display).toBe("none");
  });

  it("explica por qué no se activa una clave rechazada", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    new Dashboard();
    el("upgradeBtn").click();
    el("modalLicenseBtn").click();
    el<HTMLInputElement>("licenseKey").value = "MALA";
    el("licenseActivateBtn").click();
    await settle();

    expect(el("licenseError").textContent).toContain("no es válida");
    expect(el<HTMLButtonElement>("licenseActivateBtn").disabled).toBe(false);
    expect(isPro()).toBe(false);
  });

  it("al terminar la suscripción vuelve a los ajustes gratuitos", async () => {
    saveLicense({ key: "K", activationId: "a", checkedAt: Date.now() - 2 * 24 * 60 * 60 * 1000 });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    new Dashboard();
    el<HTMLSelectElement>("resolutionSelect").value = "2160";
    await settle();

    expect(isPro()).toBe(false);
    expect(el<HTMLSelectElement>("resolutionSelect").value).toBe("1080");
    expect(el<HTMLSelectElement>("framerateSelect").value).toBe("30");
    expect(el("userPlan").textContent).toBe("Plan gratuito");
  });
});
