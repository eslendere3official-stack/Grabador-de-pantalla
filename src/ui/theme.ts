/**
 * Tema claro y oscuro.
 *
 * El script del <head> de index.html aplica el tema antes de pintar; este
 * módulo lo cambia y lo recuerda.
 */

import { ICONS, STORAGE_KEYS } from "@/config/constants";
import { Segmented } from "./components/Segmented";

export type Theme = "light" | "dark";
export type ThemePreference = Theme | "system";

const OPTIONS: { value: ThemePreference; label: string; icon: string }[] = [
  { value: "light", label: "Claro", icon: "sun" },
  { value: "dark", label: "Oscuro", icon: "moon" },
  { value: "system", label: "Sistema", icon: "monitor" },
];

// Color de la barra del navegador, igual al --page de cada tema.
const BROWSER_BAR: Record<Theme, string> = { light: "#e9ebf1", dark: "#0a0c12" };

const listeners = new Set<() => void>();

const systemDark =
  typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : undefined;

/**
 * Preferencia guardada por el usuario.
 * @returns {ThemePreference} "dark", el tema principal, si no ha elegido ninguna.
 */
export function getThemePreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(STORAGE_KEYS.THEME);
    if (stored === "light" || stored === "system") return stored;
  } catch {
    // Sin almacenamiento se usa el tema principal.
  }
  return "dark";
}

/**
 * Tema que se muestra ahora.
 * @returns {Theme} Tema resuelto.
 */
export function getTheme(): Theme {
  const preference = getThemePreference();
  if (preference !== "system") return preference;
  return systemDark?.matches ? "dark" : "light";
}

/**
 * Aplica el tema actual a la página y avisa a los controles.
 */
function applyTheme(): void {
  const theme = getTheme();
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BROWSER_BAR[theme]);
  listeners.forEach((listener) => listener());
}

/**
 * Cambia el tema y lo recuerda.
 *
 * El tema nuevo se abre en círculo desde el control pulsado, salvo que se esté
 * grabando (congelaría un instante la vista previa) o se pida menos movimiento.
 *
 * @param {ThemePreference} preference - Preferencia elegida.
 * @param {HTMLElement} [origin] - Control desde el que se abre el círculo.
 */
export function setThemePreference(preference: ThemePreference, origin?: HTMLElement): void {
  const before = getTheme();
  try {
    localStorage.setItem(STORAGE_KEYS.THEME, preference);
  } catch {
    // Silencioso.
  }

  const animate =
    !!origin &&
    getTheme() !== before &&
    typeof document.startViewTransition === "function" &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
    !document.querySelector(".app.recording");

  if (!animate) {
    applyTheme();
    return;
  }

  const box = origin.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const root = document.documentElement;
  root.style.setProperty("--reveal-x", `${x}px`);
  root.style.setProperty("--reveal-y", `${y}px`);
  root.style.setProperty("--reveal-r", `${radius}px`);
  document.startViewTransition(applyTheme);
}

/**
 * Convierte un botón en el interruptor entre claro y oscuro.
 * @param {HTMLElement} button - Botón.
 */
export function bindThemeButton(button: HTMLElement): void {
  const update = (): void => {
    const next = getTheme() === "dark" ? "claro" : "oscuro";
    button.innerHTML = next === "claro" ? ICONS.sun : ICONS.moon;
    button.dataset.tip = `Cambiar a modo ${next}`;
    button.setAttribute("aria-label", button.dataset.tip);
  };
  button.addEventListener("click", () => {
    setThemePreference(getTheme() === "dark" ? "light" : "dark", button);
  });
  listeners.add(update);
  update();
}

/**
 * Crea el selector Claro / Oscuro / Sistema de los ajustes.
 * @param {HTMLElement} container - Contenedor.
 */
export function bindThemeOptions(container: HTMLElement): void {
  const control = new Segmented({
    name: "theme",
    label: "Tema",
    options: OPTIONS,
    value: getThemePreference(),
    onChange: (value, option) => setThemePreference(value as ThemePreference, option),
  });
  container.replaceChildren(control.getElement());
  listeners.add(() => control.setValue(getThemePreference()));
}

systemDark?.addEventListener?.("change", applyTheme);
applyTheme();
