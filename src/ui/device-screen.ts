/**
 * Pantalla única para los dispositivos que no pueden grabar.
 */

import { APP_NAME, APP_URL, ICONS } from "@/config/constants";
import { bindThemeButton } from "./theme";

// Portátil con el punto de grabación en la pantalla.
const LAPTOP_ART = `
  <svg viewBox="0 0 176 112" fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round" aria-hidden="true">
    <rect x="28" y="6" width="120" height="78" rx="9" />
    <path d="M6 98h164a10 10 0 0 1-10 8H16a10 10 0 0 1-10-8Z" />
    <circle cx="88" cy="45" r="15" class="device-art-dot" stroke="none" />
  </svg>`;

/**
 * Dirección que se comparte, sin parámetros.
 * @returns {string} Enlace a la app.
 */
function getAppLink(): string {
  return location.protocol.startsWith("http") ? location.origin + location.pathname : APP_URL;
}

/**
 * Calcula cuánto hay que agrandar la pantalla.
 *
 * Con "ver como ordenador" el móvil dibuja la página a unos 980 px de ancho y la
 * encoge hasta su tamaño real, así que la letra se ve diminuta.
 *
 * @param {number} pageWidth - Ancho al que se dibuja la página.
 * @param {number} pageHeight - Alto al que se dibuja la página.
 * @param {number} screenA - Un lado de la pantalla.
 * @param {number} screenB - El otro lado de la pantalla.
 * @returns {number} Factor, 1 si no hace falta agrandar.
 */
export function getFitScale(
  pageWidth: number,
  pageHeight: number,
  screenA: number,
  screenB: number
): number {
  // En iPhone los lados de la pantalla no cambian al girarlo: se elige el que
  // corresponde a la orientación de la página.
  const landscape = pageWidth > pageHeight;
  const real = landscape ? Math.max(screenA, screenB) : Math.min(screenA, screenB);
  if (!(real > 0) || !(pageWidth > 0)) return 1;
  return Math.min(3, Math.max(1, pageWidth / real));
}

/**
 * Muestra la pantalla que invita a seguir en el ordenador.
 * @param {HTMLElement} root - Contenedor.
 * @param {boolean} mobile - true en móviles y tablets.
 */
export function showDeviceScreen(root: HTMLElement, mobile: boolean): void {
  const canShare = typeof navigator.share === "function";
  const title = mobile ? "Graba desde tu ordenador" : "Este navegador no puede grabar";
  const text = mobile
    ? "Envíate el enlace, ábrelo allí con Chrome o Edge y empieza a grabar. Sin instalar nada."
    : "Abre SCREENREC con Chrome, Edge o Firefox actualizado y empieza a grabar.";

  root.innerHTML = `
    <button class="icon-btn device-theme" id="deviceThemeBtn" type="button"></button>
    <main class="device-inner">
      <svg class="device-logo" viewBox="0 0 700 185" role="img" aria-label="${APP_NAME}"><use href="#logo" /></svg>
      <div class="device-main">
        <div class="device-art">${LAPTOP_ART}</div>
        <h1 class="device-title">${title}</h1>
        <p class="device-text">${text}</p>
      </div>
      <div class="device-actions">
        ${canShare ? `<button class="device-btn" id="deviceShareBtn" type="button">${ICONS.share} Enviarme el enlace</button>` : ""}
        <button class="device-btn ${canShare ? "plain" : ""}" id="deviceCopyBtn" type="button"></button>
        <p class="device-link" id="deviceLink" role="status"></p>
      </div>
    </main>
  `;
  root.style.display = "block";
  bindThemeButton(document.getElementById("deviceThemeBtn")!);

  const copyBtn = document.getElementById("deviceCopyBtn")!;
  const linkEl = document.getElementById("deviceLink")!;
  const copyLabel = `${ICONS.copy} Copiar enlace`;
  copyBtn.innerHTML = copyLabel;

  document.getElementById("deviceShareBtn")?.addEventListener("click", () => {
    navigator.share({ title: APP_NAME, url: getAppLink() }).catch((error: Error) => {
      // Cerrar el menú de compartir no es un fallo.
      if (error.name !== "AbortError") linkEl.textContent = getAppLink();
    });
  });

  copyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(getAppLink());
      copyBtn.innerHTML = `${ICONS.check} Enlace copiado`;
      window.setTimeout(() => (copyBtn.innerHTML = copyLabel), 2500);
    } catch {
      // Sin permiso para copiar, se muestra para copiarlo a mano.
      linkEl.textContent = getAppLink();
    }
  });

  const fit = (): void => {
    const scale = mobile
      ? getFitScale(window.innerWidth, window.innerHeight, screen.width, screen.height)
      : 1;
    root.style.setProperty("--fit", String(scale));
  };
  fit();
  window.addEventListener("resize", fit);
}
