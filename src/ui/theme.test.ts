/**
 * Tema claro/oscuro, pantalla de carga y contadores.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { STORAGE_KEYS } from "@/config/constants";
import {
  bindThemeButton,
  bindThemeOptions,
  getTheme,
  getThemePreference,
  setThemePreference,
} from "./theme";
import { hideSplash, renderDigits } from "./motion";

const html = readFileSync(resolve(__dirname, "../../index.html"), "utf-8");

describe("Tema", () => {
  beforeEach(() => {
    document.body.innerHTML = `<button id="b"></button><div id="o"></div>`;
    localStorage.clear();
  });

  it("es oscuro si no se ha elegido ninguno", () => {
    expect(getThemePreference()).toBe("dark");
    expect(getTheme()).toBe("dark");
  });

  it("puede seguir al sistema", () => {
    setThemePreference("system");
    expect(getThemePreference()).toBe("system");
    expect(document.documentElement.dataset.theme).toBe(getTheme());
  });

  it("el botón alterna el tema, lo aplica y lo recuerda", () => {
    const button = document.getElementById("b")!;
    bindThemeButton(button);
    const before = getTheme();
    button.click();
    const after = getTheme();
    expect(after).not.toBe(before);
    expect(document.documentElement.dataset.theme).toBe(after);
    expect(localStorage.getItem(STORAGE_KEYS.THEME)).toBe(after);
    expect(button.dataset.tip).toBe(`Cambiar a modo ${after === "dark" ? "claro" : "oscuro"}`);
  });

  it("el selector de ajustes refleja los cambios hechos desde otro control", () => {
    const options = document.getElementById("o")!;
    bindThemeOptions(options);
    setThemePreference("dark");
    expect(options.querySelector<HTMLInputElement>("input:checked")!.value).toBe("dark");
    setThemePreference("system");
    expect(options.querySelector<HTMLInputElement>("input:checked")!.value).toBe("system");
    expect(localStorage.getItem(STORAGE_KEYS.THEME)).toBe("system");
  });

  it("index.html aplica el tema antes de pintar, con la misma clave", () => {
    const head = html.slice(0, html.indexOf("</head>"));
    expect(head).toContain(`localStorage.getItem("${STORAGE_KEYS.THEME}")`);
    expect(head).toContain("prefers-color-scheme");
  });
});

describe("Pantalla de carga", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
    document.body.innerHTML = `<div id="splash"></div>`;
  });
  afterEach(() => vi.useRealTimers());

  it("está en el HTML, para verse antes de que cargue el código", () => {
    expect(html).toContain('id="splash"');
  });

  it("se retira y deja la app libre", () => {
    hideSplash(performance.now());
    expect(document.getElementById("splash")).not.toBeNull();
    vi.advanceTimersByTime(3000);
    expect(document.getElementById("splash")).toBeNull();
    expect(document.body.classList.contains("ready")).toBe(true);
  });

  it("dura menos al recargar", () => {
    hideSplash(performance.now());
    vi.advanceTimersByTime(3000);
    document.body.innerHTML = `<div id="splash"></div>`;
    hideSplash(performance.now());
    vi.advanceTimersByTime(600);
    expect(document.getElementById("splash")!.classList.contains("leaving")).toBe(true);
  });
});

describe("Contadores", () => {
  it("conservan el texto y solo cambian las cifras distintas", () => {
    const el = document.createElement("span");
    el.textContent = "03:00";
    renderDigits(el, "03:00");
    expect(el.children.length).toBe(5);
    const first = el.children[0];
    renderDigits(el, "02:59");
    expect(el.textContent).toBe("02:59");
    expect(el.children[0]).toBe(first);
    renderDigits(el, "∞");
    expect(el.textContent).toBe("∞");
  });
});
