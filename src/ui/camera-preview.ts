/**
 * Vista previa de la cámara, en el sitio y con el tamaño que tendrá en el vídeo.
 */

import { getWebcamStream } from "@/core";
import { WEBCAM_MARGIN_RATIO, WEBCAM_SIZES } from "@/config/constants";
import type { WebcamPosition, WebcamSize } from "@/types";

/** Por debajo de estos fotogramas por segundo, el movimiento se ve a saltos. */
const SLOW_FPS = 18;
const MEASURE_MS = 3000;

interface CameraPreviewHandlers {
  /** La cámara se ha desconectado. */
  onLost: () => void;
  /** Estado que conviene explicar. Vacío si todo va bien. */
  onStatus: (text: string, warning?: boolean) => void;
}

export class CameraPreview {
  private stream: MediaStream | null = null;
  /** Encendido en curso: varias llamadas seguidas no deben abrir la cámara varias veces. */
  private starting: Promise<void> | null = null;
  /** Cambia en cada arranque o parada, para descartar permisos que llegan tarde. */
  private session = 0;
  private measureTimer = 0;

  /**
   * @param {HTMLVideoElement} video - Dónde se muestra.
   * @param {CameraPreviewHandlers} handlers - Avisos.
   */
  constructor(
    private readonly video: HTMLVideoElement,
    private readonly handlers: CameraPreviewHandlers
  ) {}

  /**
   * Enciende la cámara. Si ya lo está, o se está encendiendo, no hace nada más.
   * @returns {Promise<void>} Se resuelve con la cámara en pantalla.
   * @throws {Error} Si no hay cámara o se deniega el permiso.
   */
  public start(): Promise<void> {
    if (this.stream) return Promise.resolve();
    if (!this.starting) {
      const starting = this.open().finally(() => {
        if (this.starting === starting) this.starting = null;
      });
      this.starting = starting;
    }
    return this.starting;
  }

  private async open(): Promise<void> {
    this.session += 1;
    const session = this.session;
    this.handlers.onStatus("Encendiendo la cámara…");

    let stream: MediaStream;
    try {
      stream = await getWebcamStream();
    } catch (error) {
      // Si ya se había apagado, el fallo no le interesa a nadie.
      if (session !== this.session) return;
      this.handlers.onStatus("");
      throw error;
    }

    if (session !== this.session) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    this.stream = stream;
    stream.getVideoTracks()[0].onended = () => {
      this.stop();
      this.handlers.onLost();
    };
    this.video.srcObject = stream;
    this.video.style.display = "block";
    void this.video.play().catch(() => undefined);
    this.handlers.onStatus("");
    // El primer segundo no cuenta: la cámara aún ajusta la luz.
    this.measureTimer = window.setTimeout(() => this.measure(), 1000);
  }

  /**
   * Cuenta los fotogramas que entrega la cámara y avisa si son pocos.
   */
  private measure(): void {
    const count = (): number => this.video.getVideoPlaybackQuality?.().totalVideoFrames ?? NaN;
    const before = count();
    const since = performance.now();

    this.measureTimer = window.setTimeout(() => {
      const fps = Math.round(((count() - before) * 1000) / (performance.now() - since));
      // Con la pestaña oculta la cuenta no es fiable.
      if (Number.isNaN(fps) || document.hidden) return;
      if (fps === 0) {
        this.handlers.onStatus(
          "La cámara no envía imagen. Comprueba que no la use otra aplicación.",
          true
        );
      } else if (fps < SLOW_FPS) {
        this.handlers.onStatus(`Tu cámara va a ${fps} FPS. Con más luz suele ir más fluida.`, true);
      }
    }, MEASURE_MS);
  }

  /**
   * Copia de la cámara encendida para grabarla sin volver a abrirla, que en
   * algunos equipos tarda varios segundos.
   * @returns {MediaStream | undefined} Copia, que hay que detener aparte.
   */
  public share(): MediaStream | undefined {
    return this.stream?.clone();
  }

  /**
   * Apaga la cámara.
   */
  public stop(): void {
    this.session += 1;
    this.starting = null;
    window.clearTimeout(this.measureTimer);
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.video.srcObject = null;
    this.video.style.display = "none";
    this.handlers.onStatus("");
  }

  /**
   * Coloca el círculo con las mismas proporciones que usa el grabador.
   * @param {WebcamPosition} position - Esquina.
   * @param {WebcamSize} size - Tamaño.
   */
  public setLayout(position: WebcamPosition, size: WebcamSize): void {
    const ratio = WEBCAM_SIZES.find((option) => option.value === size)?.ratio ?? 0.22;
    const margin = `${WEBCAM_MARGIN_RATIO * 100}cqmin`;
    const [vertical, horizontal] = position.split("-");
    this.video.style.width = `${ratio * 100}cqmin`;
    this.video.style.inset = [
      vertical === "top" ? margin : "auto",
      horizontal === "right" ? margin : "auto",
      vertical === "bottom" ? margin : "auto",
      horizontal === "left" ? margin : "auto",
    ].join(" ");
  }
}
