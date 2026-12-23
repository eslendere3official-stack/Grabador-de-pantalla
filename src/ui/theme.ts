/**
 * Tema claro y oscuro.
 *
 * El script del <head> de index.html aplica el tema antes de pintar; este
 * módulo lo cambia y lo recuerda.
 */

import { ICONS, STORAGE_KEYS } from "@/config/constants";

export type Theme = "light" | "dark";
export type ThemePreference = Theme | "system";

const OPTIONS: { value: ThemePreference; label: string; icon: string }[] = [
  { value: "light", label: "Claro", icon: "sun" },
  { value: "dark", label: "Oscuro", icon: "moon" },
  { value: "system", label: "Sistema", icon: "monitor" },
];

// Color de la barra del navegador, igual al --page de cada tema.
const BROWSER_BAR: Record<Theme, string> = { light: "#e9ebf1", dark: "#08090d" };

const listeners = new Set<() => void>();

const systemDark =
  typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : undefined;

/**
 * Preferencia guardada por el usuario.
 * @returns {ThemePreference} "system" si no ha elegido ninguna.
 */
export function getThemePreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(STORAGE_KEYS.THEME);
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    // Sin almacenamiento se sigue el tema del sistema.
  }
  return "system";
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
    if (preference === "system") localStorage.removeItem(STORAGE_KEYS.THEME);
    else localStorage.setItem(STORAGE_KEYS.THEME, preference);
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
 * @param {HTMLElement} [iconEl] - Dónde va el icono; por defecto, el botón.
 * @param {HTMLElement} [labelEl] - Dónde va el texto, si lo hay.
 */
export function bindThemeButton(
  button: HTMLElement,
  iconEl: HTMLElement = button,
  labelEl?: HTMLElement
): void {
  const update = (): void => {
    const next = getTheme() === "dark" ? "claro" : "oscuro";
    iconEl.innerHTML = next === "claro" ? ICONS.sun : ICONS.moon;
    if (labelEl) labelEl.textContent = `Modo ${next}`;
    button.title = `Cambiar a modo ${next}`;
    button.setAttribute("aria-label", button.title);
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
  container.innerHTML = OPTIONS.map(
    ({ value, label, icon }) => `
      <label class="segmented-option">
        <input type="radio" name="theme" value="${value}" />
        <span>${ICONS[icon]} ${label}</span>
      </label>`
  ).join("");

  const inputs = container.querySelectorAll<HTMLInputElement>("input");
  inputs.forEach((input) => {
    input.addEventListener("change", () => {
      setThemePreference(input.value as ThemePreference, input.parentElement!);
    });
  });

  const update = (): void => {
    inputs.forEach((input) => (input.checked = input.value === getThemePreference()));
  };
  listeners.add(update);
  update();
}

systemDark?.addEventListener?.("change", applyTheme);
applyTheme();
