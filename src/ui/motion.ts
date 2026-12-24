/**
 * Pantalla de carga y microinteracciones.
 */

/** Tiempo mínimo de la pantalla de carga: la primera vez y al recargar. */
const SPLASH_FIRST_MS = 1500;
const SPLASH_AGAIN_MS = 500;
const SPLASH_SEEN_KEY = "screenrec_splash_seen";

/** Superficies en las que un brillo sigue al puntero. */
const SHEEN_SELECTOR = ".panel-card, .section-card, .stat-card, .faq-group";
const RIPPLE_SELECTOR = ".btn, .device-btn";

/**
 * Indica si el usuario pide menos movimiento en su sistema.
 * @returns {boolean} true si hay que evitar animaciones.
 */
function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Tiempo mínimo que debe verse la pantalla de carga.
 * @returns {number} Milisegundos.
 */
function getSplashTime(): number {
  if (prefersReducedMotion()) return 0;
  try {
    if (sessionStorage.getItem(SPLASH_SEEN_KEY)) return SPLASH_AGAIN_MS;
    sessionStorage.setItem(SPLASH_SEEN_KEY, "1");
  } catch {
    // Sin almacenamiento se trata como la primera visita.
  }
  return SPLASH_FIRST_MS;
}

/**
 * Retira la pantalla de carga cuando la app está lista.
 * @param {number} startedAt - Momento en que empezó la carga (performance.now()).
 */
export function hideSplash(startedAt: number): void {
  const splash = document.getElementById("splash");
  if (!splash) return;

  const wait = Math.max(0, getSplashTime() - (performance.now() - startedAt));
  window.setTimeout(() => {
    document.body.classList.add("ready");
    splash.classList.add("leaving");
    // Con temporizador y no con "animationend", que no llega si la pestaña
    // está oculta o las animaciones desactivadas.
    window.setTimeout(() => splash.remove(), 800);
  }, wait);
}

/**
 * Escribe un contador con una casilla por carácter.
 *
 * La tipografía no tiene cifras del mismo ancho: sin casillas, el contador
 * temblaría a cada segundo. Solo se tocan las cifras que cambian.
 *
 * @param {HTMLElement} element - Contador.
 * @param {string} text - Texto a mostrar.
 */
export function renderDigits(element: HTMLElement, text: string): void {
  if (element.textContent === text && element.firstElementChild) return;

  const chars = [...text];
  if (element.children.length !== chars.length) {
    element.replaceChildren(
      ...chars.map((char) => {
        const cell = document.createElement("span");
        cell.className = /\d/.test(char) ? "digit" : "digit-sep";
        cell.textContent = char;
        return cell;
      })
    );
    return;
  }

  chars.forEach((char, i) => {
    const cell = element.children[i] as HTMLElement;
    if (cell.textContent === char) return;
    cell.textContent = char;
    cell.className = /\d/.test(char) ? "digit" : "digit-sep";
    if (typeof cell.animate === "function" && !prefersReducedMotion()) {
      cell.animate(
        [
          { transform: "translateY(0.28em)", opacity: 0 },
          { transform: "none", opacity: 1 },
        ],
        { duration: 220, easing: "cubic-bezier(0.2, 0.9, 0.3, 1)" }
      );
    }
  });
}

/**
 * Coloca la pastilla de selección sobre un elemento.
 * @param {HTMLElement} indicator - Pastilla.
 * @param {HTMLElement | null} target - Elemento activo; sin él, se oculta.
 */
export function moveIndicator(indicator: HTMLElement, target: HTMLElement | null): void {
  indicator.style.opacity = target ? "1" : "0";
  if (!target) return;
  indicator.style.width = `${target.offsetWidth}px`;
  indicator.style.height = `${target.offsetHeight}px`;
  indicator.style.transform = `translate(${target.offsetLeft}px, ${target.offsetTop}px)`;
}

/**
 * Activa el brillo que sigue al puntero y la onda al pulsar.
 *
 * Con un único par de escuchas, que también sirven para lo que se dibuja luego.
 *
 * @param {HTMLElement} root - Elemento que recibe los eventos.
 */
export function initPointerEffects(root: HTMLElement): void {
  if (prefersReducedMotion()) return;

  root.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType === "touch" || document.querySelector(".app.recording")) return;
      const surface = (e.target as Element).closest<HTMLElement>(SHEEN_SELECTOR);
      if (!surface) return;
      const box = surface.getBoundingClientRect();
      surface.style.setProperty("--mx", `${e.clientX - box.left}px`);
      surface.style.setProperty("--my", `${e.clientY - box.top}px`);
    },
    { passive: true }
  );

  root.addEventListener("pointerdown", (e) => {
    const button = (e.target as Element).closest<HTMLElement>(RIPPLE_SELECTOR);
    if (!button || (button as HTMLButtonElement).disabled) return;
    const box = button.getBoundingClientRect();
    const ripple = document.createElement("span");
    ripple.className = "ripple";
    ripple.style.left = `${e.clientX - box.left}px`;
    ripple.style.top = `${e.clientY - box.top}px`;
    ripple.style.width = `${box.width * 2}px`;
    button.appendChild(ripple);
    window.setTimeout(() => ripple.remove(), 600);
  });
}

let toastTimer = 0;

/**
 * Muestra un aviso breve que se retira solo.
 * @param {string} message - Texto del aviso.
 * @param {{ label: string; onClick: () => void }} [action] - Botón opcional.
 */
export function showToast(message: string, action?: { label: string; onClick: () => void }): void {
  const toast = document.getElementById("toast");
  if (!toast) return;
  const hide = (): void => toast.classList.remove("visible");

  toast.textContent = message;
  if (action) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = action.label;
    button.addEventListener("click", () => {
      hide();
      action.onClick();
    });
    toast.append(button);
  }
  toast.classList.add("visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(hide, 4500);
}

/**
 * Muestra la ayuda de los elementos con `data-tip` al pasar el ratón o llegar
 * con el teclado. Es un único globo fijo: ningún contenedor puede recortarlo.
 * @param {HTMLElement} root - Elemento que recibe los eventos.
 */
export function initTooltips(root: HTMLElement): void {
  const tooltip = document.getElementById("tooltip");
  if (!tooltip) return;
  let timer = 0;

  const hide = (): void => {
    window.clearTimeout(timer);
    tooltip.classList.remove("visible");
  };
  const showFor = (target: EventTarget | null, delay: number): void => {
    hide();
    const owner = (target as Element | null)?.closest?.<HTMLElement>("[data-tip]");
    // Con el menú desplegado, el nombre ya se lee: repetirlo estorba.
    if (!owner || (owner.closest(".sidebar") && isLabelVisible(owner))) return;

    timer = window.setTimeout(() => {
      if (!owner.isConnected) return;
      tooltip.textContent = owner.dataset.tip!;
      const box = owner.getBoundingClientRect();
      const width = tooltip.offsetWidth;
      const above = box.top > tooltip.offsetHeight + 16;
      const left = box.left + box.width / 2 - width / 2;
      tooltip.style.left = `${Math.max(8, Math.min(innerWidth - width - 8, left))}px`;
      tooltip.style.top = `${above ? box.top - tooltip.offsetHeight - 8 : box.bottom + 8}px`;
      tooltip.classList.add("visible");
    }, delay);
  };

  root.addEventListener("pointerover", (e) => {
    if (e.pointerType !== "touch") showFor(e.target, 450);
  });
  root.addEventListener("focusin", (e) => {
    if ((e.target as Element).matches(":focus-visible")) showFor(e.target, 0);
  });
  root.addEventListener("focusout", hide);
  root.addEventListener("pointerdown", hide);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") hide();
  });
}

/**
 * Indica si un elemento del menú ya muestra su nombre.
 * @param {HTMLElement} owner - Elemento del menú.
 * @returns {boolean} true si el texto está a la vista.
 */
function isLabelVisible(owner: HTMLElement): boolean {
  const label = owner.querySelector<HTMLElement>(".nav-label, .user-meta, .plan-label");
  return !!label && label.offsetWidth > 0;
}
