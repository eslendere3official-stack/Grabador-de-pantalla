import { describe, it, expect, beforeEach } from "vitest";
import {
  isPro,
  saveLicense,
  clearLicense,
  getDailyLimitSeconds,
  getUsedSeconds,
  getRemainingSeconds,
  canRecord,
  consumeSeconds,
  resetUsage,
  clearLegacyData,
} from "@/core/usage";
import { FREE_DAILY_SECONDS } from "@/config/constants";

beforeEach(() => {
  localStorage.clear();
});

describe("plan gratuito", () => {
  it("empieza con el crédito diario completo", () => {
    expect(getDailyLimitSeconds()).toBe(FREE_DAILY_SECONDS);
    expect(getUsedSeconds()).toBe(0);
    expect(getRemainingSeconds()).toBe(FREE_DAILY_SECONDS);
    expect(canRecord()).toBe(true);
  });

  it("descuenta el tiempo consumido", () => {
    consumeSeconds(60);
    expect(getUsedSeconds()).toBe(60);
    expect(getRemainingSeconds()).toBe(FREE_DAILY_SECONDS - 60);
  });

  it("no permite crédito negativo y bloquea al agotarse", () => {
    consumeSeconds(FREE_DAILY_SECONDS + 100);
    expect(getRemainingSeconds()).toBe(0);
    expect(canRecord()).toBe(false);
  });

  it("resetUsage reinicia el crédito", () => {
    consumeSeconds(120);
    resetUsage();
    expect(getRemainingSeconds()).toBe(FREE_DAILY_SECONDS);
  });
});

describe("plan Pro", () => {
  it("activa y desactiva el estado Pro", () => {
    expect(isPro()).toBe(false);
    saveLicense({ key: "K", activationId: null, checkedAt: Date.now() });
    expect(isPro()).toBe(true);
    clearLicense();
    expect(isPro()).toBe(false);
  });

  it("caduca si la licencia lleva demasiados días sin comprobarse", () => {
    const day = 24 * 60 * 60 * 1000;
    saveLicense({ key: "K", activationId: null, checkedAt: Date.now() - 6 * day });
    expect(isPro()).toBe(true);
    saveLicense({ key: "K", activationId: null, checkedAt: Date.now() - 8 * day });
    expect(isPro()).toBe(false);
  });

  it("no se activa con el valor de la antigua activación por correo", () => {
    localStorage.setItem("screenrec_pro_v1", "true");
    localStorage.setItem("screenrec_email_v1", "persona@gmail.com");
    expect(isPro()).toBe(false);
    clearLegacyData();
    expect(localStorage.length).toBe(0);
  });

  it("otorga tiempo ilimitado y no consume crédito", () => {
    saveLicense({ key: "K", activationId: null, checkedAt: Date.now() });
    expect(getRemainingSeconds()).toBe(Infinity);
    consumeSeconds(1000);
    expect(getUsedSeconds()).toBe(0);
    expect(canRecord()).toBe(true);
  });
});
