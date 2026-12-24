/**
 * Módulo del Dashboard para SCREENREC (v4)
 * Controla la interfaz: sidebar, banner, grabador, plan, galería, FAQs y Pro.
 */

import {
  recorder,
  isPro,
  getRemainingSeconds,
  getDailyLimitSeconds,
  getRecordingLimitSeconds,
  consumeSeconds,
  canRecord,
  library,
  isCheckoutReady,
  activateLicense,
  refreshLicense,
  deactivateLicense,
  clearLegacyData,
  estimateStorage,
  requestPersistentStorage,
} from "@/core";
import {
  DEFAULT_CONFIG,
  FREE_DEFAULTS,
  PRO_ONLY,
  CAPTURE_SURFACES,
  ORIENTATIONS,
  RESOLUTIONS,
  FRAMERATES,
  BITRATES,
  FORMAT_OPTIONS,
  WEBCAM_POSITIONS,
  WEBCAM_SIZES,
  COUNTDOWN_SECONDS,
  ERROR_MESSAGES,
  NAV_ITEMS,
  FAQ_ITEMS,
  FAQ_CATEGORIES,
  PRO,
  POLAR,
  STORAGE_KEYS,
  ICONS,
} from "@/config/constants";
import {
  getBrowserSupportInfo,
  isFormatSupported,
  isMobileDevice,
  canCaptureScreen,
  canCaptureSystemAudio,
} from "@/utils/detect";
import { formatTime, formatFileSize } from "@/utils/format";
import { Select, type SelectOption } from "./components/Select";
import { Toggle } from "./components/Toggle";
import { Segmented } from "./components/Segmented";
import { MicControls } from "./mic-controls";
import { CameraPreview } from "./camera-preview";
import { showDeviceScreen } from "./device-screen";
import { bindThemeButton, bindThemeOptions } from "./theme";
import {
  hideSplash,
  initPointerEffects,
  initTooltips,
  moveIndicator,
  renderDigits,
  showToast,
} from "./motion";
import type {
  RecordingConfig,
  RecordingResult,
  WebcamPosition,
  WebcamSize,
  CaptureSurface,
  MissingSource,
} from "@/types";
import type { LibraryItem } from "@/core";

/** Momento de la grabación. El CSS lo lee en `data-stage`. */
type Stage = "ready" | "starting" | "countdown" | "recording" | "paused" | "processing" | "done";

const STAGE_STATUS: Record<Stage, string> = {
  ready: "Listo",
  starting: "Elige qué compartir",
  countdown: "Prepárate",
  recording: "Grabando",
  paused: "En pausa",
  processing: "Procesando",
  done: "Grabación completada",
};

/** Ajustes que pueden estar reservados al plan Pro. */
type GatedSetting = "resolution" | "framerate" | "bitrate";

/**
 * Formatea segundos como MM:SS.
 * @param {number} seconds - Segundos a formatear.
 * @returns {string} Cadena MM:SS o el símbolo de infinito.
 */
function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds)) return "∞";
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/** Ventana estrecha: el menú pasa abajo. */
const NARROW = "(max-width: 680px)";

/**
 * Comprueba una condición de pantalla.
 * @param {string} query - Media query.
 * @returns {boolean} true si se cumple.
 */
function matchesMedia(query: string): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(query).matches;
}

/**
 * Escapa texto para insertarlo de forma segura en HTML.
 * @param {string} value - Texto a escapar.
 * @returns {string} Texto escapado.
 */
function escapeHtml(value: string): string {
  const div = document.createElement("div");
  div.textContent = value;
  return div.innerHTML;
}

/**
 * Clase principal del Dashboard.
 */
export class Dashboard {
  // Escenario
  private videoStage!: HTMLElement;
  private placeholderText!: HTMLElement;
  private stageCard!: HTMLElement;
  private completion!: HTMLElement;
  private statusBadge!: HTMLElement;
  private previewVideo!: HTMLVideoElement;
  private resultVideo!: HTMLVideoElement;
  private downloadLink!: HTMLAnchorElement;
  private discardBtn!: HTMLButtonElement;
  private saveLibraryBtn!: HTMLButtonElement;
  private startBtn!: HTMLButtonElement;
  private pauseBtn!: HTMLButtonElement;
  private stopBtn!: HTMLButtonElement;
  private panControl!: HTMLElement;
  private panSlider!: HTMLInputElement;
  private actionFooter!: HTMLElement;
  private recTimer!: HTMLElement;
  private formatPill!: HTMLElement;
  private fullscreenBtn!: HTMLButtonElement;

  // Sidebar y plan
  private appEl!: HTMLElement;
  private planTimer!: HTMLElement;
  private planBarFill!: HTMLElement;
  private planBadge!: HTMLElement;
  private planNote!: HTMLElement;
  private upgradeBtn!: HTMLButtonElement;
  private userPlan!: HTMLElement;
  private libraryBadge: HTMLElement | null = null;

  // Modal
  private modalOverlay!: HTMLElement;
  private modalBox!: HTMLElement;

  // Componentes
  private orientationSelect!: Select;
  private formatSelect!: Select;
  private resolutionSelect!: Select;
  private framerateSelect!: Select;
  private qualitySelect!: Select;
  private audioToggle!: Toggle;
  private surfaceSelect!: Segmented;
  private mic!: MicControls;
  private camera!: CameraPreview;

  // Modo creador
  private creatorToggle!: Toggle;
  private webcamToggle!: Toggle;
  private webcamPositionSelect!: Select;
  private webcamSizeSelect!: Select;

  // Estado
  private currentRecording: RecordingResult | null = null;
  private currentDuration = 0;
  private savedCurrentToLibrary = false;
  private downloadedCurrent = false;
  private stage: Stage = "ready";
  private isRecording = false;
  /** true desde que se pulsa grabar hasta que empieza la captura o se cancela. */
  private isStarting = false;
  /** Fuentes pedidas que faltan en la grabación en curso. */
  private missingSources: MissingSource[] = [];
  private tickInterval: number | null = null;
  /** Inicio del tramo actual y segundos ya grabados antes de la última pausa. */
  private segmentStart = 0;
  private recordedBefore = 0;
  private recordLimitSeconds = Infinity;
  private remainingAtStart = Infinity;
  private elapsedSeconds = 0;
  private limitReached = false;
  private currentView = "dashboard";
  private renamingId: string | null = null;
  private readonly pageTitle = document.title;

  constructor() {
    this.initElements();
    this.initNav();
    this.initSidebar();
    this.initComponents();
    this.initStaticIcons();
    this.initFaq();
    bindThemeButton(document.getElementById("themeToggle")!);
    bindThemeOptions(document.getElementById("themeOptions")!);
    initPointerEffects(document.body);
    initTooltips(document.body);
    this.setupEventListeners();
    this.applyMobileDefaults();
    this.updateFormatInfo();
    this.placePlanCard();
    this.updatePlanCard();
    this.setStage("ready");
    this.updateClipBar();
    this.subscribeLibrary();
    this.applyCaptureAvailability();
    this.ensureMemberSince();
    this.updateUserChip();
    void this.checkLicense();
  }

  /**
   * Si el dispositivo no puede grabar, sustituye la app por una sola pantalla.
   *
   * Sin grabar, el resto tampoco sirve: la biblioteca solo contiene lo grabado
   * en ese mismo navegador.
   */
  private applyCaptureAvailability(): void {
    if (canCaptureScreen()) return;
    this.appEl.style.display = "none";
    showDeviceScreen(document.getElementById("deviceScreen")!, isMobileDevice());
  }

  /**
   * Obtiene las referencias a los elementos del DOM.
   */
  private initElements(): void {
    this.appEl = document.getElementById("app")!;
    this.videoStage = document.getElementById("videoStage")!;
    this.placeholderText = document.getElementById("placeholderText")!;
    this.stageCard = document.getElementById("stageCard")!;
    this.completion = document.getElementById("completion")!;
    this.statusBadge = document.getElementById("statusBadge")!;
    this.previewVideo = document.getElementById("previewVideo") as HTMLVideoElement;
    this.resultVideo = document.getElementById("resultVideo") as HTMLVideoElement;
    this.downloadLink = document.getElementById("downloadLink") as HTMLAnchorElement;
    this.discardBtn = document.getElementById("discardBtn") as HTMLButtonElement;
    this.saveLibraryBtn = document.getElementById("saveLibraryBtn") as HTMLButtonElement;
    this.startBtn = document.getElementById("startBtn") as HTMLButtonElement;
    this.pauseBtn = document.getElementById("pauseBtn") as HTMLButtonElement;
    this.stopBtn = document.getElementById("stopBtn") as HTMLButtonElement;
    this.panControl = document.getElementById("panControl")!;
    this.panSlider = document.getElementById("panSlider") as HTMLInputElement;
    this.actionFooter = document.getElementById("actionFooter")!;
    this.recTimer = document.getElementById("recTimer")!;
    this.formatPill = document.getElementById("formatPill")!;
    this.fullscreenBtn = document.getElementById("fullscreenBtn") as HTMLButtonElement;

    this.planTimer = document.getElementById("planTimer")!;
    this.planBarFill = document.getElementById("planBarFill")!;
    this.planBadge = document.getElementById("planBadge")!;
    this.planNote = document.getElementById("planNote")!;
    this.upgradeBtn = document.getElementById("upgradeBtn") as HTMLButtonElement;
    this.userPlan = document.getElementById("userPlan")!;

    this.modalOverlay = document.getElementById("modalOverlay")!;
    this.modalBox = document.getElementById("modalBox")!;
  }

  /**
   * Inserta los iconos SVG estáticos de la interfaz.
   */
  private initStaticIcons(): void {
    document.getElementById("collapseBtn")!.innerHTML = ICONS.panelClose;
    document.getElementById("userAvatar")!.innerHTML = ICONS.user;
    document.getElementById("settingsThemeIcon")!.innerHTML = ICONS.moon;
    this.fullscreenBtn.innerHTML = ICONS.expand;
    this.downloadLink.innerHTML = `${ICONS.download} Descargar`;
    this.discardBtn.innerHTML = ICONS.trash;
    this.stopBtn.innerHTML = `${ICONS.stop} Finalizar`;
    document.getElementById("viewBtn")!.innerHTML = `${ICONS.play} Ver grabación`;
    document.getElementById("completionIcon")!.innerHTML = ICONS.check;
  }

  /**
   * Construye la navegación lateral.
   */
  private initNav(): void {
    const nav = document.getElementById("nav")!;

    NAV_ITEMS.forEach((item) => {
      const btn = document.createElement("button");
      btn.className = `nav-item ${item.id === "dashboard" ? "active" : ""}`;
      btn.dataset.view = item.id;
      btn.dataset.tip = item.label;
      btn.setAttribute("aria-label", item.label);
      btn.innerHTML = `
        <span class="nav-icon">${ICONS[item.icon] ?? ""}</span>
        <span class="nav-label">${item.label}</span>
      `;

      if (item.id === "library") {
        const badge = document.createElement("span");
        badge.className = "nav-badge";
        badge.textContent = "0";
        btn.appendChild(badge);
        this.libraryBadge = badge;
      }

      btn.addEventListener("click", () => this.switchView(item.id));
      nav.appendChild(btn);
    });

    // La pastilla se recoloca al contraer el menú o cambiar el ancho.
    if (typeof ResizeObserver === "function") {
      new ResizeObserver(() => this.updateNavIndicator()).observe(nav);
    }
  }

  /**
   * Lleva la pastilla de la navegación hasta la sección activa.
   */
  private updateNavIndicator(): void {
    moveIndicator(
      document.getElementById("navIndicator")!,
      document.querySelector<HTMLElement>(".nav-item.active")
    );
  }

  /**
   * Cambia la vista activa del área principal.
   * @param {string} viewId - Vista destino.
   */
  private switchView(viewId: string): void {
    document.getElementById("toast")?.classList.remove("visible");
    this.currentView = viewId;

    document.querySelectorAll(".nav-item").forEach((el) => {
      el.classList.toggle("active", (el as HTMLElement).dataset.view === viewId);
    });

    this.updateNavIndicator();
    this.syncDevices();

    document.querySelectorAll(".view").forEach((el) => {
      (el as HTMLElement).style.display = "none";
    });
    const view = document.getElementById(`view-${viewId}`);
    if (view) view.style.display = "flex";

    // El panel de configuración solo tiene sentido en la vista de grabación,
    // y únicamente si el dispositivo puede grabar.
    const configPanel = document.getElementById("configPanel")!;
    const showConfig = viewId === "dashboard" && canCaptureScreen();
    configPanel.style.display = showConfig ? "flex" : "none";
    // Sin panel de configuración, su columna se elimina del layout.
    this.appEl.classList.toggle("no-config", !showConfig);

    // El chip de usuario se resalta cuando la vista activa es el perfil.
    document.getElementById("userChip")!.classList.toggle("active", viewId === "profile");

    if (viewId === "library") this.renderGallery();
    if (viewId === "settings") this.renderSettings();
    if (viewId === "profile") this.renderProfile();
  }

  /**
   * Configura el botón de contraer/desplegar el sidebar.
   */
  private initSidebar(): void {
    const collapseBtn = document.getElementById("collapseBtn") as HTMLButtonElement;

    // En tableta empieza contraído, para dar sitio a la vista previa.
    const stored = this.readStorage(STORAGE_KEYS.SIDEBAR);
    const collapsed = stored ? stored === "collapsed" : matchesMedia("(max-width: 1024px)");
    this.applyCollapsed(collapsed, collapseBtn);

    collapseBtn.addEventListener("click", () => {
      const next = !this.appEl.classList.contains("collapsed");
      this.applyCollapsed(next, collapseBtn);
      this.writeStorage(STORAGE_KEYS.SIDEBAR, next ? "collapsed" : "expanded");
    });

    // El logo vuelve a la vista de grabación.
    document.getElementById("brandLink")!.addEventListener("click", (e) => {
      e.preventDefault();
      this.switchView("dashboard");
    });

    // El chip de usuario abre el perfil.
    document.getElementById("userChip")!.addEventListener("click", () => {
      this.switchView("profile");
    });
  }

  /**
   * Aplica el estado contraído del sidebar.
   * @param {boolean} collapsed - true para contraer.
   * @param {HTMLButtonElement} btn - Botón de contraer.
   */
  private applyCollapsed(collapsed: boolean, btn: HTMLButtonElement): void {
    this.appEl.classList.toggle("collapsed", collapsed);
    btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
    btn.dataset.tip = collapsed ? "Desplegar menú" : "Contraer menú";
    btn.setAttribute("aria-label", btn.dataset.tip);
  }

  // ============================================
  // Opciones y bloqueo del plan Pro
  // ============================================

  /**
   * Indica si un valor concreto está reservado al plan Pro.
   * @param {GatedSetting} setting - Ajuste al que pertenece el valor.
   * @param {string} value - Valor a comprobar.
   * @returns {boolean} true si requiere Pro.
   */
  private isProOnly(setting: GatedSetting, value: string): boolean {
    const lists: Record<GatedSetting, readonly string[]> = {
      resolution: PRO_ONLY.resolutions,
      framerate: PRO_ONLY.framerates,
      bitrate: PRO_ONLY.bitrates,
    };
    return lists[setting].includes(value);
  }

  /**
   * Construye las opciones de un ajuste marcando las que son Pro.
   * @param {GatedSetting} setting - Ajuste a construir.
   * @returns {SelectOption[]} Opciones para el select.
   */
  private buildGatedOptions(setting: GatedSetting): SelectOption[] {
    const source: Record<GatedSetting, Record<string, { label: string }>> = {
      resolution: RESOLUTIONS,
      framerate: FRAMERATES,
      bitrate: BITRATES,
    };
    const pro = isPro();

    return Object.entries(source[setting]).map(([value, { label }]) => ({
      value,
      label: !pro && this.isProOnly(setting, value) ? `${label} · Pro` : label,
    }));
  }

  /**
   * Gestiona el cambio de un ajuste que puede requerir Pro.
   * Si el usuario gratuito elige una opción Pro, se revierte y se ofrece la mejora.
   * @param {GatedSetting} setting - Ajuste modificado.
   * @param {Select} select - Componente afectado.
   * @param {() => void} [onValid] - Acción si el valor es válido.
   */
  private handleGatedChange(setting: GatedSetting, select: Select, onValid?: () => void): void {
    const value = select.getValue();

    if (!isPro() && this.isProOnly(setting, value)) {
      select.setValue(FREE_DEFAULTS[setting]);
      this.updateClipBar();
      this.openProModal(false, setting);
      return;
    }

    onValid?.();
  }

  /**
   * Reconstruye las opciones al cambiar de plan (pone o quita los candados).
   */
  private refreshProGating(): void {
    // Al perder Pro, los valores reservados vuelven a los del plan gratuito.
    const allowed = (setting: GatedSetting, value: string): string =>
      !isPro() && this.isProOnly(setting, value) ? FREE_DEFAULTS[setting] : value;
    const resolution = allowed("resolution", this.resolutionSelect.getValue());
    const framerate = allowed("framerate", this.framerateSelect.getValue());
    const bitrate = allowed("bitrate", this.qualitySelect.getValue());

    this.resolutionSelect.setOptions(this.buildGatedOptions("resolution"));
    this.framerateSelect.setOptions(this.buildGatedOptions("framerate"));
    this.qualitySelect.setOptions(this.buildGatedOptions("bitrate"));

    this.resolutionSelect.setValue(resolution);
    this.framerateSelect.setValue(framerate);
    this.qualitySelect.setValue(bitrate);
  }

  /**
   * Crea los controles de configuración con iconos SVG.
   */
  private initComponents(): void {
    const row = (icon: string, text: string): string =>
      `<span class="label-icon">${ICONS[icon] ?? ""}</span>${text}`;

    // El plan gratuito arranca con valores permitidos; Pro con los máximos.
    const pro = isPro();
    const initial = {
      resolution: pro ? DEFAULT_CONFIG.resolution : FREE_DEFAULTS.resolution,
      framerate: pro ? DEFAULT_CONFIG.framerate : FREE_DEFAULTS.framerate,
      bitrate: pro ? DEFAULT_CONFIG.bitrate : FREE_DEFAULTS.bitrate,
    };

    this.surfaceSelect = new Segmented({
      name: "surface",
      label: "Qué quieres grabar",
      className: "stacked",
      options: CAPTURE_SURFACES,
      value: "browser",
      onChange: () => this.updateReadyMessage(),
    });

    this.orientationSelect = new Select({
      id: "orientationSelect",
      label: row("orientation", "Orientación"),
      labelAsHtml: true,
      tip: "Horizontal para YouTube, vertical para Reels y TikTok.",
      options: Object.entries(ORIENTATIONS).map(([value, { label }]) => ({ value, label })),
      value: DEFAULT_CONFIG.orientation,
      onChange: (value) => this.handleOrientationChange(value as "horizontal" | "vertical"),
    });

    this.resolutionSelect = new Select({
      id: "resolutionSelect",
      label: row("monitor", "Resolución"),
      labelAsHtml: true,
      tip: "El vídeo nunca supera el tamaño real de lo que grabas.",
      options: this.buildGatedOptions("resolution"),
      value: initial.resolution,
      onChange: () =>
        this.handleGatedChange("resolution", this.resolutionSelect, () => this.updateClipBar()),
    });

    this.framerateSelect = new Select({
      id: "framerateSelect",
      label: row("zap", "Fotogramas"),
      labelAsHtml: true,
      tip: "30 FPS basta para tutoriales. 60 FPS da más fluidez en juegos y vídeo.",
      options: this.buildGatedOptions("framerate"),
      value: initial.framerate,
      onChange: () =>
        this.handleGatedChange("framerate", this.framerateSelect, () => this.updateClipBar()),
    });

    this.qualitySelect = new Select({
      id: "qualitySelect",
      label: row("sparkles", "Calidad"),
      labelAsHtml: true,
      tip: "Más Mbps, más detalle y archivos más grandes.",
      options: this.buildGatedOptions("bitrate"),
      value: initial.bitrate,
      onChange: () => this.handleGatedChange("bitrate", this.qualitySelect),
    });

    this.formatSelect = new Select({
      id: "formatSelect",
      label: row("file", "Formato"),
      labelAsHtml: true,
      tip: "MP4 para editar o subir a redes. WebM para páginas web.",
      options: FORMAT_OPTIONS.map((option) => ({ value: option.value, label: option.label })),
      value: DEFAULT_CONFIG.format,
      onChange: () => {
        this.updateFormatInfo();
        this.updateClipBar();
      },
    });

    this.audioToggle = new Toggle({
      id: "recordAudio",
      label: row("volume", "Audio del sistema"),
      labelAsHtml: true,
      checked: DEFAULT_CONFIG.includeAudio && canCaptureSystemAudio(),
      disabled: !canCaptureSystemAudio(),
      onChange: () => {
        this.updateClipBar();
        this.updateReadyMessage();
      },
    });
    if (!canCaptureSystemAudio()) {
      this.audioToggle.getElement().dataset.tip =
        "Este navegador no permite grabar el audio del sistema. Usa Chrome o Edge.";
    }

    this.mic = new MicControls({
      onChange: () => this.updateClipBar(),
      onError: (message) => this.showDeviceError("Micrófono no disponible", message),
    });

    this.initCreatorControls();

    this.replacePlaceholder("surface", this.surfaceSelect.getElement());
    this.replacePlaceholder("orientation", this.orientationSelect.getElement());
    this.replacePlaceholder("resolution", this.resolutionSelect.getElement());
    this.replacePlaceholder("framerate", this.framerateSelect.getElement());
    this.replacePlaceholder("quality", this.qualitySelect.getElement());
    this.replacePlaceholder("format", this.formatSelect.getElement());
    this.replacePlaceholder("audioToggleWrapper", this.audioToggle.getElement());

    this.updateClipBar();
  }

  /**
   * Crea los controles de la cámara y del modo creador.
   *
   * Son funciones Pro: en el plan gratuito, el interruptor abre la oferta de
   * mejora en lugar de activarse.
   */
  private initCreatorControls(): void {
    const proLabel = (icon: string, text: string, detail = ""): string =>
      `<span class="label-icon">${ICONS[icon]}</span>
      <span class="label-text">${text}${detail && `<small>${detail}</small>`}</span>
      <span class="badge-pro">Pro</span>`;

    this.webcamToggle = new Toggle({
      id: "webcamOverlay",
      label: proLabel("camera", "Cámara"),
      labelAsHtml: true,
      checked: DEFAULT_CONFIG.webcam,
      onChange: (checked) => void this.handleWebcamToggle(checked),
    });

    const updateLayout = (): void =>
      this.camera.setLayout(
        this.webcamPositionSelect.getValue() as WebcamPosition,
        this.webcamSizeSelect.getValue() as WebcamSize
      );

    this.webcamPositionSelect = new Select({
      id: "webcamPositionSelect",
      label: "Posición",
      options: WEBCAM_POSITIONS.map((option) => ({ value: option.value, label: option.label })),
      value: DEFAULT_CONFIG.webcamPosition,
      onChange: updateLayout,
    });

    this.webcamSizeSelect = new Select({
      id: "webcamSizeSelect",
      label: "Tamaño",
      options: WEBCAM_SIZES.map((option) => ({ value: option.value, label: option.label })),
      value: DEFAULT_CONFIG.webcamSize,
      onChange: updateLayout,
    });

    this.creatorToggle = new Toggle({
      id: "creatorMode",
      label: proLabel("clock", "Modo creador", `Cuenta atrás de ${COUNTDOWN_SECONDS} s`),
      labelAsHtml: true,
      checked: false,
      onChange: (checked) => {
        if (checked && !isPro()) {
          this.creatorToggle.setChecked(false);
          this.openProModal(false, undefined, "creator");
        }
      },
    });

    this.camera = new CameraPreview(document.getElementById("cameraPreview") as HTMLVideoElement, {
      onLost: () => {
        this.webcamToggle.setChecked(false);
        this.updateWebcamOptions();
        showToast("La cámara se ha desconectado.");
      },
      onStatus: (text, warning = false) => {
        const status = document.getElementById("webcamStatus")!;
        status.textContent = text;
        status.classList.toggle("warning", warning);
      },
    });
    updateLayout();

    this.replacePlaceholder("webcamToggleWrapper", this.webcamToggle.getElement());
    this.replacePlaceholder("webcamPosition", this.webcamPositionSelect.getElement());
    this.replacePlaceholder("webcamSize", this.webcamSizeSelect.getElement());
    this.replacePlaceholder("creatorToggleWrapper", this.creatorToggle.getElement());
    this.updateWebcamOptions();
  }

  /**
   * Enciende o apaga la cámara (reservada a Pro) y su vista previa.
   * @param {boolean} checked - Estado del interruptor.
   */
  private async handleWebcamToggle(checked: boolean): Promise<void> {
    if (checked && !isPro()) {
      this.webcamToggle.setChecked(false);
      this.openProModal(false, undefined, "camera");
      return;
    }

    this.updateWebcamOptions();
    if (!checked) {
      this.camera.stop();
      return;
    }
    try {
      await this.camera.start();
    } catch (error) {
      this.webcamToggle.setChecked(false);
      this.updateWebcamOptions();
      this.showDeviceError("Cámara no disponible", (error as Error).message);
    }
  }

  /**
   * Explica por qué no se puede usar la cámara o el micrófono.
   * @param {string} title - Título del aviso.
   * @param {string} message - Motivo.
   */
  private showDeviceError(title: string, message: string): void {
    this.showAlertModal(
      title,
      `${message} Revisa el permiso en el icono que hay junto a la dirección de la página y vuelve a activarlo.`
    );
  }

  /**
   * Enciende la cámara y el micrófono de la vista previa solo cuando se ven.
   *
   * Se sueltan al salir de esta sección. Durante la grabación, la cámara ya sale
   * en el vídeo, pero el medidor del micrófono sigue siendo útil.
   */
  private syncDevices(): void {
    const visible = this.currentView === "dashboard";
    // Con una grabación terminada se ve hasta que se reproduce el vídeo.
    const idle =
      this.stage === "ready" ||
      this.stage === "starting" ||
      (this.stage === "done" && this.completion.style.display !== "none");
    const cameraOn = visible && idle && this.webcamToggle.getChecked();
    if (!cameraOn) this.camera.stop();
    else void this.handleWebcamToggle(true);

    this.mic.setListening(visible || this.isRecording);
  }

  /**
   * Muestra los ajustes de la cámara solo si está activa.
   */
  private updateWebcamOptions(): void {
    const options = document.getElementById("webcamOptions")!;
    options.style.display = this.webcamToggle.getChecked() ? "grid" : "none";
  }

  /**
   * Sustituye un contenedor por el elemento del componente.
   * @param {string} id - Id del contenedor.
   * @param {HTMLElement} element - Elemento a insertar.
   */
  private replacePlaceholder(id: string, element: HTMLElement): void {
    const container = document.getElementById(id);
    if (container) container.replaceWith(element);
  }

  /**
   * En móvil, grabar en vertical (9:16) por defecto.
   */
  private applyMobileDefaults(): void {
    if (matchesMedia(NARROW)) {
      this.orientationSelect.setValue("vertical");
      this.handleOrientationChange("vertical");
    }
  }

  /**
   * Construye el acordeón de preguntas frecuentes.
   */
  private initFaq(): void {
    const list = document.getElementById("faqList");
    if (!list) return;

    list.innerHTML = "";

    // Se agrupa por categorías: cada bloque es una tarjeta con sus preguntas
    // separadas por líneas, en lugar de cajas suel­tas de alturas dispares.
    FAQ_CATEGORIES.forEach((category) => {
      const items = FAQ_ITEMS.filter((faq) => faq.category === category);
      if (items.length === 0) return;

      const group = document.createElement("section");
      group.className = "faq-group";

      const header = document.createElement("header");
      header.className = "faq-group-head";
      header.innerHTML = `
        <h3 class="faq-group-title">${category}</h3>
        <span class="faq-group-count">${items.length}</span>
      `;
      group.appendChild(header);

      const body = document.createElement("div");
      body.className = "faq-group-body";

      items.forEach((faq) => {
        const item = document.createElement("div");
        item.className = "faq-item";

        const question = document.createElement("button");
        question.className = "faq-question";
        question.type = "button";
        question.setAttribute("aria-expanded", "false");
        question.innerHTML = `
          <span class="faq-question-text">${faq.question}</span>
          <span class="faq-chevron">${ICONS.chevronDown}</span>
        `;

        const answer = document.createElement("div");
        answer.className = "faq-answer";
        answer.innerHTML = `<div class="faq-answer-inner">${faq.answer}</div>`;

        question.addEventListener("click", () => {
          const open = item.classList.toggle("open");
          question.setAttribute("aria-expanded", open ? "true" : "false");
        });

        item.appendChild(question);
        item.appendChild(answer);
        body.appendChild(item);
      });

      group.appendChild(body);
      list.appendChild(group);
    });
  }

  /**
   * Registra los listeners de la interfaz.
   */
  private setupEventListeners(): void {
    this.startBtn.addEventListener("click", () => void this.handleStartRecording());
    this.pauseBtn.addEventListener("click", () => {
      if (recorder.getState().isPaused) recorder.resumeRecording();
      else recorder.pauseRecording();
    });
    this.stopBtn.addEventListener("click", () => void this.handleStopRecording());
    this.discardBtn.addEventListener("click", () => this.handleDiscard());
    this.saveLibraryBtn.addEventListener("click", () => void this.handleSaveToLibrary());
    document.getElementById("viewBtn")!.addEventListener("click", () => {
      this.completion.style.display = "none";
      this.syncDevices();
      this.resultVideo.controls = true;
      void this.resultVideo.play().catch(() => undefined);
    });
    this.downloadLink.addEventListener("click", () => {
      this.downloadedCurrent = true;
    });

    // Cerrar la página a mitad de una grabación, o sin guardarla, la perdería.
    window.addEventListener("beforeunload", (e) => {
      if (this.isRecording || this.hasUnsavedRecording()) e.preventDefault();
    });
    this.upgradeBtn.addEventListener("click", () => this.openProModal());
    this.fullscreenBtn.addEventListener("click", () => this.toggleFullscreen());

    document.getElementById("galleryClearBtn")!.addEventListener("click", () => {
      this.confirmClearLibrary();
    });

    this.panSlider.addEventListener("input", () => {
      recorder.updatePanValue(parseFloat(this.panSlider.value) / 100);
    });

    this.modalOverlay.addEventListener("click", (e) => {
      if (e.target === this.modalOverlay) this.closeModal();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && this.modalOverlay.style.display === "flex") {
        this.closeModal();
      }
    });

    recorder.subscribe((event, data) => {
      switch (event) {
        case "start":
          this.handleRecordingStart();
          break;
        case "pause":
          // Se guarda lo grabado: el tiempo en pausa no cuenta ni gasta crédito.
          this.recordedBefore = this.getElapsedSeconds();
          this.setStage("paused");
          break;
        case "resume":
          this.segmentStart = Date.now();
          this.setStage("recording");
          break;
        case "warning":
          this.missingSources.push(data as MissingSource);
          break;
        case "stop":
          this.handleRecordingStop(data as RecordingResult);
          break;
        case "error":
          this.handleRecordingError(data as Error);
          break;
      }
    });
  }

  /**
   * Mantiene el badge de la biblioteca sincronizado.
   */
  private subscribeLibrary(): void {
    const update = (items: LibraryItem[]): void => {
      if (this.libraryBadge) {
        const grew = items.length > Number(this.libraryBadge.textContent);
        this.libraryBadge.textContent = String(items.length);
        // Al guardar, el contador da un pequeño salto.
        this.libraryBadge.classList.remove("bump");
        if (grew) {
          void this.libraryBadge.offsetWidth;
          this.libraryBadge.classList.add("bump");
        }
        this.libraryBadge.classList.toggle("visible", items.length > 0);
      }
      if (this.currentView === "library") this.renderGallery();
    };
    library.subscribe(update);
    update(library.getAll());
  }

  /**
   * Actualiza el aviso del formato de salida (incluye fallback).
   */
  private updateFormatInfo(): void {
    const formatInfo = document.getElementById("formatInfo");
    if (!formatInfo || !this.formatSelect) return;

    const preferred = this.formatSelect.getValue() as "mp4" | "webm";

    // Repetir el formato ya elegido no aporta nada: el aviso solo aparece
    // cuando hay información nueva, es decir, si el navegador no lo admite y
    // se va a grabar en otro formato.
    if (isFormatSupported(preferred)) {
      formatInfo.style.display = "none";
      return;
    }

    const fallback = preferred === "mp4" ? "WebM (VP9)" : "MP4 (H.264)";
    formatInfo.innerHTML = `Tu navegador no admite <strong>${preferred.toUpperCase()}</strong>. Se grabará en <strong>${fallback}</strong>.`;
    formatInfo.style.display = "block";
  }

  /**
   * Actualiza los indicadores de la barra de estado del clip.
   */
  private updateClipBar(): void {
    if (!this.resolutionSelect) return;

    const res = this.resolutionSelect.getValue();
    document.getElementById("resolutionPill")!.textContent =
      res === "2160" ? "4K" : res === "1440" ? "2K" : "1080p";
    document.getElementById("fpsPill")!.textContent = `${this.framerateSelect.getValue()} FPS`;
    this.formatPill.textContent = this.formatSelect.getValue().toUpperCase();

    const audioPill = document.getElementById("audioPill");
    if (audioPill) {
      // Lo que falta en la grabación en curso no se anuncia como incluido.
      const system = this.audioToggle.getChecked() && !this.missingSources.includes("systemAudio");
      const mic = this.mic.isEnabled() && !this.missingSources.includes("mic");
      audioPill.textContent =
        system && mic ? "Audio y voz" : system ? "Con audio" : mic ? "Solo voz" : "Sin audio";
      audioPill.classList.toggle("off", !system && !mic);
    }
  }

  /**
   * Coloca la tarjeta del plan: al pie del menú o, en ventanas estrechas (donde
   * el menú es una barra sin sitio), al final de la configuración.
   */
  private placePlanCard(): void {
    const card = document.getElementById("planCard")!;
    const place = (): void => {
      if (matchesMedia(NARROW)) document.getElementById("configPanel")!.append(card);
      else document.getElementById("sidebarTail")!.prepend(card);
    };
    place();
    window.matchMedia?.(NARROW).addEventListener?.("change", place);

    // Contraída solo muestra el tiempo: al pulsarla cuenta el resto.
    card.addEventListener("click", (e) => {
      const compact = this.appEl.classList.contains("collapsed") && !matchesMedia(NARROW);
      if (compact && !isPro() && e.target !== this.upgradeBtn) this.openProModal();
    });
  }

  /**
   * Actualiza la tarjeta del plan y el chip de usuario.
   * @param {number} [liveRemaining] - Segundos restantes en vivo durante la grabación.
   */
  private updatePlanCard(liveRemaining?: number): void {
    const pro = isPro();
    const remaining = liveRemaining ?? getRemainingSeconds();
    const label = document.getElementById("planLabel")!;

    // El CSS oculta con esta clase las marcas «Pro» de los ajustes.
    this.appEl.classList.toggle("is-pro", pro);
    this.planBadge.textContent = pro ? "Tu plan Pro" : "Tu plan gratuito";
    renderDigits(this.planTimer, formatClock(remaining));
    label.textContent = pro ? "Grabación sin límite" : "Tiempo disponible hoy";
    this.planBarFill.style.width = pro
      ? "100%"
      : `${Math.max(0, Math.min(100, (remaining / getDailyLimitSeconds()) * 100))}%`;
    this.planNote.textContent = pro
      ? "¡Gracias por tu apoyo!"
      : remaining > 0
        ? "Tu tiempo se renueva diariamente."
        : "Ya lo has usado todo. Mañana se renueva.";
    this.upgradeBtn.style.display = pro ? "none" : "flex";
    this.userPlan.textContent = pro ? "Plan Pro" : "Plan gratuito";
    document.getElementById("planCard")!.dataset.tip = pro
      ? "Plan Pro"
      : `Plan gratuito: te quedan ${formatClock(remaining)} hoy`;

    if (this.stage === "ready") this.updateReadyMessage();
  }

  /**
   * Muestra un nombre coherente con el plan en el chip de usuario.
   */
  private updateUserChip(): void {
    const nameEl = document.getElementById("userName");
    if (nameEl) nameEl.textContent = isPro() ? "Cuenta Pro" : "Invitado";
  }

  /**
   * Aplica el cambio de orientación.
   * @param {("horizontal"|"vertical")} orientation - Orientación elegida.
   */
  private handleOrientationChange(orientation: "horizontal" | "vertical"): void {
    const isVertical = orientation === "vertical";
    this.videoStage.classList.toggle("vertical", isVertical);
    this.updateClipBar();
  }

  /**
   * Inicia la grabación aplicando el límite del plan.
   */
  private async handleStartRecording(): Promise<void> {
    if (this.isRecording || this.isStarting) return;

    if (!canRecord()) {
      this.openProModal(true);
      return;
    }

    // Grabar de nuevo sustituye el resultado anterior: no perderlo sin avisar.
    if (this.hasUnsavedRecording()) {
      this.confirmDiscardAndRecord();
      return;
    }

    try {
      this.isStarting = true;
      this.missingSources = [];
      this.releaseCurrentRecording();
      this.lockControls(true);
      this.setStage("starting");

      const config: RecordingConfig = {
        surface: this.surfaceSelect.getValue() as CaptureSurface,
        orientation: this.orientationSelect.getValue() as "horizontal" | "vertical",
        resolution: this.resolutionSelect.getValue() as "1080" | "1440" | "2160",
        framerate: this.framerateSelect.getValue() as "30" | "60",
        bitrate: this.qualitySelect.getValue() as "8000000" | "16000000" | "30000000",
        includeAudio: this.audioToggle.getChecked(),
        format: this.formatSelect.getValue() as "mp4" | "webm",
        // Cámara y cuenta atrás, solo con Pro
        webcam: this.webcamToggle.getChecked() && isPro(),
        webcamStream: this.webcamToggle.getChecked() && isPro() ? this.camera.share() : undefined,
        webcamPosition: this.webcamPositionSelect.getValue() as WebcamPosition,
        webcamSize: this.webcamSizeSelect.getValue() as WebcamSize,
        includeMic: this.mic.isEnabled(),
        micDeviceId: this.mic.getDeviceId(),
        countdown: this.creatorToggle.getChecked() && isPro(),
      };

      // La cuenta atrás va después de elegir qué compartir y justo antes de
      // grabar, para dar tiempo a prepararse.
      // El resultado llega por el evento "stop"; los fallos, por "error".
      await recorder.startRecording(
        config,
        this.previewVideo,
        config.countdown ? () => this.runCountdown() : undefined
      );
    } catch (error) {
      console.error("Error al iniciar grabación:", error);
      this.handleRecordingError(error as Error);
    }
  }

  /**
   * La captura ha empezado de verdad: arranca el contador y el límite del plan.
   *
   * No se hace antes porque elegir qué compartir y conceder permisos puede
   * llevar un rato, y ese tiempo no debe gastar el crédito gratuito.
   */
  private handleRecordingStart(): void {
    this.isStarting = false;
    this.isRecording = true;
    this.remainingAtStart = getRemainingSeconds();
    this.recordLimitSeconds = getRecordingLimitSeconds();
    this.limitReached = false;
    this.elapsedSeconds = 0;
    this.recordedBefore = 0;
    this.segmentStart = Date.now();
    this.setStage("recording");
    this.updateClipBar();
    // El grabador centra el enfoque al arrancar; se respeta el del deslizador.
    recorder.updatePanValue(parseFloat(this.panSlider.value) / 100);
    this.startTick();
  }

  /**
   * Segundos grabados, sin contar las pausas.
   * @returns {number} Duración del vídeo hasta ahora.
   */
  private getElapsedSeconds(): number {
    if (this.stage === "paused") return this.recordedBefore;
    return this.recordedBefore + (Date.now() - this.segmentStart) / 1000;
  }

  /**
   * Indica si hay una grabación terminada que no se ha guardado ni descargado.
   * @returns {boolean} true si se perdería al descartarla.
   */
  private hasUnsavedRecording(): boolean {
    return !!this.currentRecording && !this.savedCurrentToLibrary && !this.downloadedCurrent;
  }

  /**
   * Suelta la grabación mostrada y libera su memoria. La biblioteca usa su
   * propia copia, así que lo guardado allí no se ve afectado.
   */
  private releaseCurrentRecording(): void {
    if (this.currentRecording) URL.revokeObjectURL(this.currentRecording.url);
    this.currentRecording = null;
    this.savedCurrentToLibrary = false;
    this.downloadedCurrent = false;
  }

  /**
   * Pide confirmación antes de sustituir una grabación sin guardar.
   */
  private confirmDiscardAndRecord(): void {
    this.modalBox.classList.remove("modal-wide");
    this.modalBox.innerHTML = `
      <h2>${ICONS.info} Tienes una grabación sin guardar</h2>
      <p class="modal-sub">
        Si empiezas otra, la anterior se perderá. Vuelve atrás para descargarla o
        guardarla en Grabaciones.
      </p>
      <div class="modal-actions">
        <button class="btn btn-secondary" id="keepRecordingBtn">Volver</button>
        <button class="btn btn-strong" id="replaceRecordingBtn">Descartar y grabar</button>
      </div>
    `;
    this.modalOverlay.style.display = "flex";

    document.getElementById("keepRecordingBtn")!.addEventListener("click", () => this.closeModal());
    document.getElementById("replaceRecordingBtn")!.addEventListener("click", () => {
      this.closeModal();
      this.releaseCurrentRecording();
      void this.handleStartRecording();
    });
  }

  /**
   * Muestra una cuenta atrás antes de empezar a grabar.
   * @returns {Promise<void>} Se resuelve cuando termina la cuenta.
   */
  private runCountdown(): Promise<void> {
    const overlay = document.getElementById("countdownOverlay");
    const number = document.getElementById("countdownNumber");
    if (!overlay || !number) return Promise.resolve();

    return new Promise((resolve) => {
      let remaining = COUNTDOWN_SECONDS;
      // Al compartir otra pestaña el navegador salta a ella: el título deja ver
      // la cuenta desde allí.
      const pageTitle = document.title;
      document.title = `${remaining}… ${pageTitle}`;
      this.setStage("countdown");
      number.textContent = String(remaining);
      overlay.style.display = "flex";

      const tick = window.setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          window.clearInterval(tick);
          overlay.style.display = "none";
          document.title = pageTitle;
          resolve();
          return;
        }
        number.textContent = String(remaining);
        document.title = `${remaining}… ${pageTitle}`;
        // Reinicia la animación en cada número.
        number.classList.remove("tick");
        void number.offsetWidth;
        number.classList.add("tick");
      }, 1000);
    });
  }

  /**
   * Detiene la grabación en curso.
   */
  private async handleStopRecording(): Promise<void> {
    if (!this.isRecording) return;
    this.elapsedSeconds = this.getElapsedSeconds();
    this.setStage("processing");
    try {
      await recorder.stopRecording();
    } catch (error) {
      console.error("Error al detener grabación:", error);
      this.handleRecordingError(error as Error);
    }
  }

  /**
   * Temporizador de grabación: actualiza contadores y aplica el límite.
   */
  private startTick(): void {
    this.stopTick();
    this.tickInterval = window.setInterval(() => {
      if (this.stage !== "recording") return;
      this.elapsedSeconds = this.getElapsedSeconds();
      renderDigits(this.recTimer, formatTime(this.elapsedSeconds));
      document.title = `● ${formatClock(this.elapsedSeconds)} · ${this.pageTitle}`;

      if (!isPro()) {
        const remaining = Math.max(0, this.remainingAtStart - this.elapsedSeconds);
        this.updatePlanCard(remaining);

        if (this.elapsedSeconds >= this.recordLimitSeconds) {
          this.limitReached = true;
          this.stopTick();
          void this.handleStopRecording();
        }
      }
    }, 250);
  }

  /**
   * Detiene el temporizador.
   */
  private stopTick(): void {
    if (this.tickInterval) {
      window.clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }

  /**
   * Procesa el fin de la grabación.
   * @param {RecordingResult} result - Resultado devuelto por el grabador.
   */
  private handleRecordingStop(result: RecordingResult): void {
    this.isRecording = false;
    this.stopTick();
    // Con la pestaña oculta el contador avanza a saltos: se recalcula al final.
    // Si se detuvo con el botón, ya se hizo al pulsarlo.
    if (this.stage !== "processing") this.elapsedSeconds = this.getElapsedSeconds();
    this.currentRecording = result;
    this.currentDuration = this.elapsedSeconds;
    this.savedCurrentToLibrary = false;
    this.downloadedCurrent = false;

    consumeSeconds(this.elapsedSeconds);
    this.updatePlanCard();
    this.showResult(result);
    this.lockControls(false);

    if (this.missingSources.length > 0) {
      this.showMissingSources();
    } else if (this.limitReached) {
      this.openProModal(true);
    }
  }

  /**
   * Avisa de lo que se pidió y no está en el vídeo recién grabado.
   */
  private showMissingSources(): void {
    const messages: string[] = [];
    const devices = this.missingSources.filter((source) => source !== "systemAudio");

    if (devices.length > 0) {
      const names = devices.map((s) => (s === "mic" ? "el micrófono" : "la cámara"));
      messages.push(
        `No se pudo usar ${names.join(" ni ")}, así que el vídeo no lo incluye. Comprueba que esté conectado y que el navegador tenga permiso.`
      );
    }
    if (this.missingSources.includes("systemAudio")) {
      messages.push(
        "El vídeo no incluye el audio del sistema, porque no se compartió. La próxima vez, activa <strong>Compartir audio</strong> en la ventana donde eliges qué grabar. Si no lo necesitas, apaga <strong>Audio del sistema</strong>."
      );
    }

    const title =
      devices.length > 0 ? "Se grabó sin una de tus fuentes" : "Se grabó sin el audio del sistema";
    // Ya avisado: el siguiente cambio de ajustes parte de lo que está activado.
    this.missingSources = [];
    this.showAlertModal(title, messages.join("<br /><br />"));
  }

  /**
   * Gestiona errores de grabación.
   * @param {Error} error - Error capturado.
   */
  private handleRecordingError(error: Error): void {
    this.isRecording = false;
    this.isStarting = false;
    this.stopTick();
    this.lockControls(false);
    this.resetUI();

    const message = error?.message || ERROR_MESSAGES.RECORDING_FAILED;
    // El usuario cancelando el diálogo de compartir no es un fallo real.
    if (message !== ERROR_MESSAGES.PERMISSION_DENIED) {
      this.showAlertModal("No se pudo grabar", message);
    }
  }

  /**
   * Muestra el resultado de la grabación.
   * @param {RecordingResult} result - Resultado.
   */
  private showResult(result: RecordingResult): void {
    this.resultVideo.src = result.url;
    this.resultVideo.controls = false;
    this.downloadLink.href = result.url;
    this.downloadLink.download = result.filename;
    this.saveLibraryBtn.disabled = false;
    this.saveLibraryBtn.innerHTML = `${ICONS.save} Guardar`;
    document.getElementById("completionMeta")!.textContent =
      `${formatClock(this.elapsedSeconds)} · ${formatFileSize(result.blob.size)} · ${result.ext.toUpperCase()}`;
    renderDigits(this.recTimer, formatTime(this.elapsedSeconds));
    this.setStage("done");

    const used = recorder.getLastFormat();
    if (used?.fellBack) this.updateFormatInfo();
  }

  /**
   * Guarda la grabación actual en la biblioteca del navegador.
   */
  private async handleSaveToLibrary(): Promise<void> {
    if (!this.currentRecording || this.savedCurrentToLibrary) return;

    this.saveLibraryBtn.disabled = true;
    this.saveLibraryBtn.textContent = "Guardando...";

    try {
      // Pedir almacenamiento duradero para que el navegador no borre los
      // vídeos automáticamente si necesita liberar espacio.
      void requestPersistentStorage();

      await library.add({
        filename: this.currentRecording.filename,
        blob: this.currentRecording.blob,
        durationSeconds: this.currentDuration,
      });

      this.savedCurrentToLibrary = true;
      this.saveLibraryBtn.innerHTML = `<span class="pop">${ICONS.check}</span> Guardada`;
      showToast("Guardada en Grabaciones.", {
        label: "Ver",
        onClick: () => this.switchView("library"),
      });
    } catch (error) {
      console.error("No se pudo guardar en la biblioteca:", error);
      this.saveLibraryBtn.disabled = false;
      this.saveLibraryBtn.innerHTML = `${ICONS.save} Guardar`;
      this.showAlertModal(
        "No se pudo guardar",
        "Parece que no hay espacio suficiente en el navegador. Descarga el vídeo o elimina grabaciones antiguas e inténtalo de nuevo."
      );
    }
  }

  /**
   * Descarta la grabación actual, con confirmación si se perdería.
   */
  private handleDiscard(): void {
    if (!this.hasUnsavedRecording()) {
      this.discardCurrent();
      return;
    }

    this.modalBox.classList.remove("modal-wide");
    this.modalBox.innerHTML = `
      <h2>${ICONS.trash} Descartar grabación</h2>
      <p class="modal-sub">
        No la has descargado ni guardado en Grabaciones. Si la descartas, no se podrá
        recuperar.
      </p>
      <div class="modal-actions">
        <button class="btn btn-secondary" id="cancelDiscardBtn">Volver</button>
        <button class="btn btn-strong" id="confirmDiscardBtn">Descartar</button>
      </div>
    `;
    this.modalOverlay.style.display = "flex";

    document.getElementById("cancelDiscardBtn")!.addEventListener("click", () => this.closeModal());
    document.getElementById("confirmDiscardBtn")!.addEventListener("click", () => {
      this.closeModal();
      this.discardCurrent();
    });
  }

  /**
   * Suelta la grabación actual y vuelve al estado inicial.
   */
  private discardCurrent(): void {
    this.releaseCurrentRecording();
    this.resetUI();
  }

  /**
   * Bloquea o desbloquea los controles durante la grabación.
   * @param {boolean} locked - true para bloquear.
   */
  private lockControls(locked: boolean): void {
    this.orientationSelect.setDisabled(locked);
    this.formatSelect.setDisabled(locked);
    this.resolutionSelect.setDisabled(locked);
    this.framerateSelect.setDisabled(locked);
    this.qualitySelect.setDisabled(locked);
    this.audioToggle.setDisabled(locked || !canCaptureSystemAudio());

    this.surfaceSelect.setDisabled(locked);
    this.creatorToggle.setDisabled(locked);
    this.webcamToggle.setDisabled(locked);
    this.webcamPositionSelect.setDisabled(locked);
    this.webcamSizeSelect.setDisabled(locked);
    this.mic.setDisabled(locked);
  }

  /**
   * Cambia toda el área de captura al momento indicado de la grabación.
   *
   * Es el único sitio que decide qué se ve en cada uno.
   *
   * @param {Stage} stage - Momento de la grabación.
   */
  private setStage(stage: Stage): void {
    const entering = stage !== this.stage;
    this.stage = stage;
    this.stageCard.dataset.stage = stage;
    this.statusBadge.textContent = STAGE_STATUS[stage];

    const show = (element: HTMLElement, visible: boolean, display = "flex"): void => {
      element.style.display = visible ? display : "none";
    };
    const live = stage === "recording" || stage === "paused" || stage === "processing";
    const done = stage === "done";

    // Escenario
    show(this.placeholderText, stage === "ready" || stage === "starting");
    show(this.previewVideo, live || stage === "countdown", "block");
    show(this.resultVideo, done, "block");
    show(this.completion, done);
    const isVertical = this.orientationSelect.getValue() === "vertical";
    this.videoStage.classList.toggle("vertical", isVertical);
    show(this.panControl, isVertical && live, "block");

    // Barra inferior: un botón principal que se convierte en pausar y finalizar
    show(this.startBtn, !live);
    this.startBtn.disabled = stage === "starting" || stage === "countdown";
    this.startBtn.classList.toggle("loading", this.startBtn.disabled);
    document.getElementById("startLabel")!.textContent = done
      ? "Grabar nuevamente"
      : stage === "starting"
        ? "Esperando…"
        : "Iniciar grabación";
    show(this.pauseBtn, stage === "recording" || stage === "paused");
    this.pauseBtn.innerHTML =
      stage === "paused" ? `${ICONS.play} Reanudar` : `${ICONS.pause} Pausar`;
    show(this.stopBtn, live);
    this.stopBtn.disabled = stage === "processing";
    show(this.actionFooter, done, "grid");
    show(document.getElementById("clipSpecs")!, !done);
    document.getElementById("clipLimitLabel")!.textContent = !live
      ? "Duración"
      : Number.isFinite(this.recordLimitSeconds)
        ? `Máximo ${formatClock(this.recordLimitSeconds)}`
        : "Sin límite";

    // Detiene los adornos al grabar: los recursos del equipo son para el vídeo.
    this.appEl.classList.toggle("recording", live);
    document.title = stage === "paused" ? `En pausa · ${this.pageTitle}` : this.pageTitle;

    if (stage === "ready" || stage === "starting") this.updateReadyMessage();
    if (entering) this.syncDevices();
  }

  /**
   * Explica el siguiente paso según la fuente elegida y el tiempo disponible.
   */
  private updateReadyMessage(): void {
    const surface = CAPTURE_SURFACES.find(({ value }) => value === this.surfaceSelect.getValue())!;
    const audio = this.audioToggle.getChecked();
    document.getElementById("surfaceHint")!.textContent =
      surface.value === "window" && audio
        ? "El navegador puede no ofrecer el sonido de una ventana. Si lo necesitas, elige Pestaña."
        : "";

    let title = "Todo listo para grabar";
    let hint = `Pulsa «Iniciar grabación» y elige ${surface.target}.${
      audio ? " Para que tenga sonido, activa «Compartir audio» en esa misma ventana." : ""
    }`;
    if (this.stage === "starting") {
      title = "Elige qué compartir";
      hint = "El navegador ha abierto una ventana con tus opciones.";
    } else if (!canRecord()) {
      title = "Has usado tus 3 minutos de hoy";
      hint = "Tu tiempo se renueva mañana. Con Pro puedes grabar sin límite.";
    }

    if (this.stage === "ready") {
      this.statusBadge.textContent = canRecord() ? STAGE_STATUS.ready : "Sin tiempo hoy";
    }
    this.stageCard.classList.toggle("no-credit", !canRecord());
    document.getElementById("placeholderIcon")!.innerHTML = ICONS[surface.icon];
    document.getElementById("placeholderTitle")!.textContent = title;
    document.getElementById("placeholderHint")!.textContent = hint;
  }

  /**
   * Vuelve al estado inicial, listo para grabar.
   */
  private resetUI(): void {
    this.previewVideo.srcObject = null;
    this.resultVideo.removeAttribute("src");
    this.missingSources = [];
    renderDigits(this.recTimer, "00:00:00");
    this.setStage("ready");
    this.updateClipBar();
  }

  /**
   * Alterna pantalla completa del escenario.
   */
  private toggleFullscreen(): void {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void this.videoStage.requestFullscreen?.();
    }
  }

  // ============================================
  // Galería (biblioteca a pantalla completa)
  // ============================================

  /**
   * Dibuja la galería con miniaturas y acciones.
   */
  private renderGallery(): void {
    const grid = document.getElementById("galleryGrid");
    const subtitle = document.getElementById("gallerySubtitle");
    const clearBtn = document.getElementById("galleryClearBtn") as HTMLButtonElement | null;
    if (!grid) return;

    const items = library.getAll();

    if (subtitle) {
      subtitle.textContent =
        items.length === 0
          ? "Todavía no has guardado ninguna grabación."
          : `${items.length} ${items.length === 1 ? "grabación" : "grabaciones"} · ${formatFileSize(library.totalSize())}`;
    }
    if (clearBtn) clearBtn.style.display = items.length > 0 ? "flex" : "none";

    const warning = document.getElementById("galleryWarning");
    if (warning) {
      warning.innerHTML = library.isPersistent
        ? "Tus grabaciones se guardan <strong>en este navegador</strong> y siguen aquí aunque cierres la página. No se suben a ningún servidor, así que <strong>no estarán en otros dispositivos</strong>: descarga lo importante para tenerlo a salvo."
        : "Este navegador no permite guardar grabaciones de forma permanente, así que <strong>se perderán al recargar la página</strong>. Descarga lo que quieras conservar.";
      warning.classList.toggle("info", library.isPersistent);
      warning.style.display = "block";
    }

    grid.innerHTML = "";

    if (items.length === 0) {
      grid.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">${ICONS.film}</div>
          <h3 class="empty-state-title">Aquí verás tus grabaciones</h3>
          <p>Cuando termines una, pulsa «Guardar» para tenerla siempre a mano.</p>
          <button class="btn btn-primary" id="emptyRecordBtn">Hacer mi primera grabación</button>
        </div>`;
      document
        .getElementById("emptyRecordBtn")!
        .addEventListener("click", () => this.switchView("dashboard"));
      return;
    }

    items.forEach((item) => grid.appendChild(this.buildGalleryItem(item)));
  }

  /**
   * Construye una tarjeta de la galería.
   * @param {LibraryItem} item - Grabación a representar.
   * @returns {HTMLElement} Elemento de la tarjeta.
   */
  private buildGalleryItem(item: LibraryItem): HTMLElement {
    const card = document.createElement("div");
    card.className = "gallery-item";
    card.dataset.id = item.id;

    const date = item.createdAt.toLocaleString("es", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    const isRenaming = this.renamingId === item.id;

    card.innerHTML = `
      <button class="gallery-thumb" type="button" aria-label="Reproducir ${escapeHtml(item.filename)}">
        <video src="${item.url}#t=0.1" preload="metadata" muted playsinline></video>
        <span class="gallery-play">${ICONS.play}</span>
        <span class="gallery-duration">${formatClock(item.durationSeconds)}</span>
      </button>
      <div class="gallery-body">
        ${
          isRenaming
            ? `<input class="gallery-name-input" type="text" value="${escapeHtml(item.filename)}" />`
            : `<div class="gallery-name">${escapeHtml(item.filename)}</div>`
        }
        <div class="gallery-meta">${date} · ${formatFileSize(item.size)}</div>
        <div class="gallery-actions">
          <a class="icon-btn" href="${item.url}" download="${escapeHtml(item.filename)}" data-tip="Descargar" aria-label="Descargar">${ICONS.download}</a>
          <button class="icon-btn" data-action="rename" data-tip="Cambiar nombre" aria-label="Cambiar nombre">${ICONS.edit}</button>
          <button class="icon-btn danger" data-action="delete" data-tip="Eliminar" aria-label="Eliminar">${ICONS.trash}</button>
        </div>
      </div>
    `;

    card.querySelector(".gallery-thumb")!.addEventListener("click", () => {
      this.openPlayerModal(item);
    });

    card.querySelector('[data-action="rename"]')!.addEventListener("click", () => {
      this.renamingId = item.id;
      this.renderGallery();
      const input = document.querySelector<HTMLInputElement>(
        `.gallery-item[data-id="${item.id}"] .gallery-name-input`
      );
      input?.focus();
      input?.select();
    });

    card.querySelector('[data-action="delete"]')!.addEventListener("click", () => {
      this.confirmDeleteItem(item);
    });

    const input = card.querySelector<HTMLInputElement>(".gallery-name-input");
    if (input) {
      const commit = (): void => {
        if (this.renamingId !== item.id) return;
        this.renamingId = null;
        // Con un nombre no válido la biblioteca no cambia ni avisa: hay que
        // redibujar para volver al nombre anterior.
        void library.rename(item.id, input.value).then((renamed) => {
          if (!renamed) this.renderGallery();
        });
      };
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") commit();
        if (e.key === "Escape") {
          this.renamingId = null;
          this.renderGallery();
        }
      });
      input.addEventListener("blur", commit);
    }

    return card;
  }

  /**
   * Abre un reproductor grande para una grabación.
   * @param {LibraryItem} item - Grabación a reproducir.
   */
  private openPlayerModal(item: LibraryItem): void {
    this.modalBox.classList.add("modal-wide");
    this.modalBox.innerHTML = `
      <h2>${ICONS.play} ${escapeHtml(item.filename)}</h2>
      <p class="modal-sub">${formatFileSize(item.size)} · ${formatClock(item.durationSeconds)}</p>
      <video class="modal-player" src="${item.url}" controls autoplay playsinline></video>
      <button class="modal-close" id="modalCloseBtn">Cerrar</button>
    `;
    this.modalOverlay.style.display = "flex";
    document.getElementById("modalCloseBtn")!.addEventListener("click", () => this.closeModal());
  }

  /**
   * Pide confirmación antes de eliminar una grabación.
   * @param {LibraryItem} item - Grabación a eliminar.
   */
  private confirmDeleteItem(item: LibraryItem): void {
    this.modalBox.classList.remove("modal-wide");
    this.modalBox.innerHTML = `
      <h2>${ICONS.trash} Eliminar grabación</h2>
      <p class="modal-sub">
        Se eliminará <strong>${escapeHtml(item.filename)}</strong>.
        Esta acción no se puede deshacer y el vídeo no se podrá recuperar.
      </p>
      <div class="modal-actions">
        <button class="btn btn-secondary" id="cancelDeleteBtn">Cancelar</button>
        <button class="btn btn-strong" id="confirmDeleteBtn">Eliminar</button>
      </div>
    `;
    this.modalOverlay.style.display = "flex";

    document.getElementById("cancelDeleteBtn")!.addEventListener("click", () => this.closeModal());
    document.getElementById("confirmDeleteBtn")!.addEventListener("click", () => {
      void library.remove(item.id);
      showToast("Grabación eliminada.");
      this.closeModal();
    });
  }

  /**
   * Pide confirmación antes de vaciar la biblioteca.
   */
  private confirmClearLibrary(): void {
    if (library.count() === 0) return;

    this.modalBox.classList.remove("modal-wide");
    this.modalBox.innerHTML = `
      <h2>${ICONS.trash} Eliminar todas</h2>
      <p class="modal-sub">
        Se eliminarán las <strong>${library.count()}</strong> grabaciones guardadas.
        Esta acción no se puede deshacer.
      </p>
      <div class="modal-actions">
        <button class="btn btn-secondary" id="cancelClearBtn">Cancelar</button>
        <button class="btn btn-strong" id="confirmClearBtn">Eliminar todas</button>
      </div>
    `;
    this.modalOverlay.style.display = "flex";

    document.getElementById("cancelClearBtn")!.addEventListener("click", () => this.closeModal());
    document.getElementById("confirmClearBtn")!.addEventListener("click", () => {
      void library.clear();
      this.closeModal();
    });
  }

  // ============================================
  // Perfil
  // ============================================

  /**
   * Lee un valor de localStorage de forma segura.
   * @param {string} key - Clave a leer.
   * @returns {string | null} Valor o null.
   */
  private readStorage(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  /**
   * Guarda un valor en localStorage de forma segura.
   * @param {string} key - Clave.
   * @param {string} value - Valor.
   */
  private writeStorage(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Silencioso.
    }
  }

  /**
   * Registra la fecha del primer uso (para mostrarla en el perfil).
   */
  private ensureMemberSince(): void {
    if (!this.readStorage(STORAGE_KEYS.MEMBER_SINCE)) {
      this.writeStorage(STORAGE_KEYS.MEMBER_SINCE, new Date().toISOString());
    }
  }

  /**
   * Formatea una fecha ISO como texto legible.
   * @param {string | null} iso - Fecha en ISO.
   * @returns {string} Fecha formateada o un guion.
   */
  private formatDate(iso: string | null): string {
    if (!iso) return "—";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "—";
    return date.toLocaleDateString("es", { day: "numeric", month: "long", year: "numeric" });
  }

  /**
   * Renderiza la vista de perfil de usuario.
   */
  private renderProfile(): void {
    const pro = isPro();
    const items = library.getAll();
    const totalSeconds = items.reduce((sum, item) => sum + item.durationSeconds, 0);

    // Cabecera
    const hero = document.getElementById("profileHero")!;
    hero.innerHTML = `
      <div class="profile-avatar">${pro ? ICONS.crown : ICONS.user}</div>
      <div class="profile-info">
        <div class="profile-name">${pro ? "Cuenta Pro" : "Invitado"}</div>
        <div class="profile-sub">
          ${
            pro
              ? "Licencia activada en este navegador."
              : "Puedes usar la app sin crear una cuenta."
          }
        </div>
        <span class="profile-tag ${pro ? "pro" : ""}">
          ${pro ? ICONS.crown : ICONS.user} ${pro ? "Plan Pro" : "Plan gratuito"}
        </span>
      </div>
      <div class="profile-actions" id="profileActions"></div>
    `;

    const actions = document.getElementById("profileActions")!;
    if (pro) {
      const logout = document.createElement("button");
      logout.className = "btn btn-secondary";
      logout.innerHTML = `${ICONS.logout} Quitar Pro de este navegador`;
      logout.addEventListener("click", () => this.confirmLogoutPro());
      actions.appendChild(logout);
    }

    // Estadísticas
    const stats: { icon: string; value: string; label: string }[] = [
      { icon: "film", value: String(items.length), label: "Grabaciones guardadas" },
      { icon: "clock", value: formatClock(totalSeconds), label: "Tiempo grabado" },
      { icon: "database", value: formatFileSize(library.totalSize()), label: "Espacio ocupado" },
      {
        icon: "zap",
        value: pro ? "∞" : formatClock(getRemainingSeconds()),
        label: pro ? "Tiempo disponible" : "Crédito restante hoy",
      },
    ];

    const statGrid = document.getElementById("profileStats")!;
    statGrid.innerHTML = stats
      .map(
        (stat) => `
        <div class="stat-card">
          <span class="stat-icon">${ICONS[stat.icon] ?? ""}</span>
          <div>
            <div class="stat-value">${stat.value}</div>
            <div class="stat-label">${stat.label}</div>
          </div>
        </div>`
      )
      .join("");

    // Detalle del plan
    const planCard = document.getElementById("profilePlanCard")!;
    planCard.innerHTML = `
      <h3 class="card-title">Mi plan</h3>
      <div class="data-list">
        <div class="data-row"><span class="data-label">Plan actual</span><span class="data-value">${pro ? "SCREENREC Pro" : "Gratuito"}</span></div>
        <div class="data-row"><span class="data-label">Tiempo de grabación</span><span class="data-value">${pro ? "Sin límite" : "3 minutos al día"}</span></div>
        <div class="data-row"><span class="data-label">Resolución máxima</span><span class="data-value">${pro ? "4K (2160p)" : "1080p"}</span></div>
        <div class="data-row"><span class="data-label">Fotogramas por segundo</span><span class="data-value">${pro ? "60 FPS" : "30 FPS"}</span></div>
        <div class="data-row"><span class="data-label">Calidad máxima</span><span class="data-value">${pro ? "30 Mbps" : "8 Mbps"}</span></div>
        ${pro ? `<div class="data-row"><span class="data-label">Pro activado el</span><span class="data-value">${this.formatDate(this.readStorage(STORAGE_KEYS.PRO_SINCE))}</span></div>` : ""}
      </div>
    `;

    // Datos y privacidad
    const dataCard = document.getElementById("profileDataCard")!;
    dataCard.innerHTML = `
      <h3 class="card-title">Mis datos</h3>
      <div class="data-list">
        <div class="data-row"><span class="data-label">Usas SCREENREC desde</span><span class="data-value">${this.formatDate(this.readStorage(STORAGE_KEYS.MEMBER_SINCE))}</span></div>
        <div class="data-row"><span class="data-label">Dónde se guarda todo</span><span class="data-value">Solo en este navegador</span></div>
        <div class="data-row"><span class="data-label">Grabaciones en servidores</span><span class="data-value">Ninguna</span></div>
      </div>
      <p class="plan-note" style="margin-top:12px">
        Tus vídeos no salen de este dispositivo. Si activas Pro, la clave de licencia se
        comprueba con Polar, la plataforma de pago. Si cambias de navegador o borras los
        datos de navegación, tendrás que introducirla de nuevo.
      </p>
    `;
  }

  /**
   * Pide confirmación antes de quitar Pro de este navegador.
   */
  private confirmLogoutPro(): void {
    this.modalBox.classList.remove("modal-wide");
    this.modalBox.innerHTML = `
      <h2>${ICONS.logout} Quitar Pro de este navegador</h2>
      <p class="modal-sub">
        Volverás al plan gratuito aquí (3 minutos al día y 1080p) y podrás usar tu
        clave en otro dispositivo. Tus grabaciones guardadas <strong>no se borran</strong>.
        Esto <strong>no cancela la suscripción</strong>: eso se hace en tu portal de Polar.
      </p>
      <div class="modal-error" id="logoutError"></div>
      <div class="modal-actions">
        <button class="btn btn-secondary" id="cancelLogoutBtn">Cancelar</button>
        <button class="btn btn-strong" id="confirmLogoutBtn">Quitar Pro</button>
      </div>
    `;
    this.modalOverlay.style.display = "flex";

    const confirmBtn = document.getElementById("confirmLogoutBtn") as HTMLButtonElement;
    const errorEl = document.getElementById("logoutError")!;
    document.getElementById("cancelLogoutBtn")!.addEventListener("click", () => this.closeModal());
    confirmBtn.addEventListener("click", async () => {
      confirmBtn.disabled = true;
      if (!(await deactivateLicense())) {
        confirmBtn.disabled = false;
        errorEl.textContent = "No se pudo conectar con Polar. Inténtalo de nuevo.";
        return;
      }
      this.refreshPlanUI();
      this.closeModal();
    });
  }

  /**
   * Actualiza toda la interfaz cuando cambia el plan.
   */
  private refreshPlanUI(): void {
    const pro = isPro();
    this.refreshProGating();
    this.updateClipBar();
    this.updatePlanCard();
    this.updateUserChip();

    if (!pro) {
      this.creatorToggle.setChecked(false);
      this.webcamToggle.setChecked(false);
      this.camera.stop();
    }
    this.updateWebcamOptions();

    if (this.currentView === "profile") this.renderProfile();
    if (this.currentView === "settings") this.renderSettings();
  }

  /**
   * Comprueba en segundo plano que la licencia sigue vigente.
   */
  private async checkLicense(): Promise<void> {
    // A mitad de una grabación no se cambia el plan: se revisará al volver.
    if ((await refreshLicense()) && !this.isRecording && !this.isStarting) this.refreshPlanUI();
  }

  // ============================================
  // Ajustes
  // ============================================

  /**
   * Renderiza la vista de ajustes.
   */
  private renderSettings(): void {
    const summary = document.getElementById("planSummary")!;
    const pro = isPro();

    // Iconos de las tarjetas.
    const icons: Record<string, string> = {
      settingsPlanIcon: pro ? ICONS.crown : ICONS.user,
      settingsStorageIcon: ICONS.database,
      settingsDeviceIcon: ICONS.monitor,
    };
    Object.entries(icons).forEach(([id, icon]) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = icon;
    });

    const planRows: { label: string; value: string; strong?: boolean }[] = [
      { label: "Plan actual", value: pro ? "SCREENREC Pro" : "Gratuito", strong: true },
      {
        label: "Crédito restante hoy",
        value: pro ? "Ilimitado" : formatClock(getRemainingSeconds()),
        strong: true,
      },
      { label: "Tiempo de grabación", value: pro ? "Sin límite" : "3 minutos al día" },
      { label: "Resolución máxima", value: pro ? "4K (2160p)" : "1080p" },
      { label: "Fotogramas por segundo", value: pro ? "60 FPS" : "30 FPS" },
      { label: "Modo creador", value: pro ? "Incluido" : "Solo Pro" },
    ];

    summary.innerHTML = planRows
      .map(
        (row) => `
        <div class="data-row">
          <span class="data-label">${row.label}</span>
          <span class="data-value${row.strong ? " strong" : ""}">${row.value}</span>
        </div>`
      )
      .join("");

    const container = document.getElementById("toolsInfo")!;
    const support = getBrowserSupportInfo();
    const rows: { label: string; ok: boolean }[] = [
      { label: "Captura de pantalla", ok: canCaptureScreen() },
      { label: "Grabación de vídeo", ok: support.mediaRecorder },
      { label: "Procesado de vídeo", ok: support.canvasCaptureStream },
      { label: "Audio del sistema", ok: support.audioContext && canCaptureSystemAudio() },
      { label: "Exportar en MP4 (H.264)", ok: isFormatSupported("mp4") },
      { label: "Exportar en WebM (VP9)", ok: isFormatSupported("webm") },
    ];

    container.innerHTML = rows
      .map(
        (row) => `
        <div class="data-row">
          <span class="data-label">${row.label}</span>
          <span class="data-value ${row.ok ? "ok" : "no"}">${row.ok ? "Disponible" : "No disponible"}</span>
        </div>`
      )
      .join("");

    // Uso de almacenamiento de la biblioteca.
    void this.renderStorageInfo();

    const actions = document.getElementById("settingsActions")!;
    actions.innerHTML = "";

    if (pro) {
      const disable = document.createElement("button");
      disable.className = "btn btn-secondary";
      disable.textContent = "Quitar Pro de este navegador";
      disable.addEventListener("click", () => this.confirmLogoutPro());
      actions.appendChild(disable);
    }
  }

  /**
   * Añade a los ajustes una fila con el espacio ocupado por las grabaciones.
   */
  private async renderStorageInfo(): Promise<void> {
    const container = document.getElementById("storageInfo");
    if (!container) return;

    const count = library.count();
    const estimate = await estimateStorage();

    const rows: { label: string; value: string; ok?: boolean }[] = [
      { label: "Grabaciones guardadas", value: String(count) },
      { label: "Espacio que ocupan", value: formatFileSize(library.totalSize()) },
      {
        label: "Guardado permanente",
        value: library.isPersistent ? "Activado" : "No disponible",
        ok: library.isPersistent,
      },
    ];

    if (estimate && estimate.quotaBytes > 0) {
      rows.push({
        label: "Espacio disponible",
        value: formatFileSize(Math.max(0, estimate.quotaBytes - estimate.usedBytes)),
      });
    }

    container.innerHTML = rows
      .map(
        (row) => `
        <div class="data-row">
          <span class="data-label">${row.label}</span>
          <span class="data-value ${row.ok === undefined ? "" : row.ok ? "ok" : "no"}">${row.value}</span>
        </div>`
      )
      .join("");
  }

  // ============================================
  // Pro: compra y activación
  // ============================================

  /**
   * Abre la ventana de mejora a Pro.
   * @param {boolean} [limitHit] - true si se abre por agotar el tiempo.
   * @param {GatedSetting} [blockedSetting] - Ajuste Pro que se intentó usar.
   */
  private openProModal(
    limitHit = false,
    blockedSetting?: GatedSetting,
    blockedFeature?: "creator" | "camera"
  ): void {
    this.modalBox.classList.remove("modal-wide");
    const features = PRO.features.map((f) => `<li>${f}</li>`).join("");
    const canBuy = isCheckoutReady();

    const settingNames: Record<GatedSetting, string> = {
      resolution: "esa resolución",
      framerate: "60 FPS",
      bitrate: "ese bitrate",
    };

    let subtitle = "Graba sin límites de tiempo ni de calidad.";
    if (limitHit) {
      subtitle = "Has usado los 3 minutos gratis de hoy. Desbloquea Pro para grabar sin límites.";
    } else if (blockedSetting) {
      subtitle = `Para grabar con ${settingNames[blockedSetting]} necesitas el plan Pro.`;
    } else if (blockedFeature === "creator") {
      subtitle = "El modo creador, con cuenta atrás al empezar, es una función Pro.";
    } else if (blockedFeature === "camera") {
      subtitle = "Mostrar tu cámara sobre el vídeo es una función Pro.";
    }

    this.modalBox.innerHTML = `
      <h2>${ICONS.sparkles} SCREENREC Pro</h2>
      <p class="modal-sub">${subtitle}</p>
      <div class="modal-price">${canBuy ? PRO.priceLabel : "Muy pronto"}</div>
      <ul class="modal-features">${features}</ul>
      ${
        canBuy
          ? `<div class="modal-actions">
        <button class="btn btn-secondary" id="modalLicenseBtn">${ICONS.lock} Ya tengo una clave</button>
        <button class="btn btn-pro" id="modalCheckoutBtn">Suscribirme</button>
      </div>`
          : ""
      }
      <button class="modal-close" id="modalCloseBtn">${canBuy ? "Ahora no" : "Cerrar"}</button>
    `;

    this.modalOverlay.style.display = "flex";

    document.getElementById("modalCloseBtn")!.addEventListener("click", () => this.closeModal());
    document.getElementById("modalLicenseBtn")?.addEventListener("click", () => {
      this.openLicenseModal();
    });
    document.getElementById("modalCheckoutBtn")?.addEventListener("click", () => {
      window.open(POLAR.checkoutUrl, "_blank", "noopener");
      // Al volver de pagar, el campo para pegar la clave ya está a la vista.
      this.openLicenseModal();
    });
  }

  /**
   * Pide la clave de licencia y activa Pro.
   */
  private openLicenseModal(): void {
    this.modalBox.innerHTML = `
      <h2>${ICONS.lock} Activa Pro</h2>
      <p class="modal-sub">
        Pega la clave de licencia que te dio Polar al completar la compra. También está en
        tu portal de cliente, al que entras desde el correo de confirmación.
      </p>
      <input type="text" class="modal-input" id="licenseKey" placeholder="Clave de licencia" aria-label="Clave de licencia" autocomplete="off" spellcheck="false" />
      <div class="modal-error" id="licenseError" role="alert"></div>
      <div class="modal-actions">
        <button class="btn btn-secondary" id="licenseCancelBtn">Cancelar</button>
        <button class="btn btn-primary" id="licenseActivateBtn">Activar Pro</button>
      </div>
    `;

    const input = document.getElementById("licenseKey") as HTMLInputElement;
    const errorEl = document.getElementById("licenseError")!;
    const activateBtn = document.getElementById("licenseActivateBtn") as HTMLButtonElement;
    input.focus();

    const activate = async (): Promise<void> => {
      // Cada activación ocupa una plaza: evitar que un doble Intro gaste dos.
      if (activateBtn.disabled) return;
      if (!input.value.trim()) {
        errorEl.textContent = "Introduce tu clave de licencia.";
        return;
      }

      errorEl.textContent = "";
      activateBtn.disabled = true;
      activateBtn.textContent = "Activando...";
      const result = await activateLicense(input.value);

      if (result.ok) {
        this.writeStorage(STORAGE_KEYS.PRO_SINCE, new Date().toISOString());
        this.refreshPlanUI();
        this.showProSuccess();
        return;
      }

      activateBtn.disabled = false;
      activateBtn.textContent = "Activar Pro";
      errorEl.textContent = {
        invalid: "La clave no es válida o la suscripción ha terminado. Revisa que esté completa.",
        "device-limit":
          "Esta clave ya está en uso en el máximo de dispositivos. Quita Pro de uno de ellos desde su perfil.",
        network: "No se pudo conectar con Polar. Revisa tu conexión e inténtalo de nuevo.",
      }[result.reason];
    };

    document.getElementById("licenseCancelBtn")!.addEventListener("click", () => this.closeModal());
    activateBtn.addEventListener("click", () => void activate());
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") void activate();
    });
  }

  /**
   * Mensaje de éxito tras activar Pro.
   */
  private showProSuccess(): void {
    this.modalOverlay.style.display = "flex";
    this.modalBox.innerHTML = `
      <h2>${ICONS.check} ¡Pro activado!</h2>
      <p class="modal-success">Ya puedes grabar sin límite de tiempo, en 4K y a 60 FPS.</p>
      <div class="modal-actions">
        <button class="btn btn-primary" id="successCloseBtn">Empezar a grabar</button>
      </div>
    `;
    document.getElementById("successCloseBtn")!.addEventListener("click", () => {
      this.closeModal();
      this.switchView("dashboard");
    });
  }

  /**
   * Muestra un aviso simple en un modal.
   * @param {string} title - Título del aviso.
   * @param {string} message - Mensaje a mostrar.
   */
  private showAlertModal(title: string, message: string): void {
    this.modalBox.classList.remove("modal-wide");
    this.modalBox.innerHTML = `
      <h2>${title}</h2>
      <p class="modal-sub">${message}</p>
      <div class="modal-actions">
        <button class="btn btn-primary" id="alertCloseBtn">Entendido</button>
      </div>
    `;
    this.modalOverlay.style.display = "flex";
    document.getElementById("alertCloseBtn")!.addEventListener("click", () => this.closeModal());
  }

  /**
   * Cierra el modal activo.
   */
  private closeModal(): void {
    this.modalOverlay.style.display = "none";
    this.modalBox.innerHTML = "";
    this.modalBox.classList.remove("modal-wide");
  }
}

/**
 * Arranca la interfaz cargando antes las grabaciones guardadas.
 */
async function bootstrap(): Promise<void> {
  // La carga es tolerante a fallos: si no hay almacenamiento, la app arranca igual.
  clearLegacyData();
  const startedAt = performance.now();
  try {
    await library.init();
    new Dashboard();
  } finally {
    // También si algo falla: la pantalla de carga nunca debe tapar la app.
    hideSplash(startedAt);
  }
}

/**
 * Inicializa el dashboard cuando el DOM esté listo.
 */
export function initDashboard(): void {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => void bootstrap());
  } else {
    void bootstrap();
  }
}
