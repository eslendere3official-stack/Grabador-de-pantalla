/**
 * Vista previa de la cámara, en el sitio y con el tamaño que tendrá en el vídeo.
 */

import { getWebcamStream } from "@/core";
import { WEBCAM_MARGIN_RATIO, WEBCAM_SIZES } from "@/config/constants";
import type { WebcamPosition, WebcamSize } from "@/types";

export class CameraPreview {
  private stream: MediaStream | null = null;
  /** Cambia en cada arranque o parada, para descartar permisos que llegan tarde. */
  private session = 0;

  /**
   * @param {HTMLVideoElement} video - Dónde se muestra.
   * @param {() => void} onLost - La cámara se ha desconectado.
   */
  constructor(
    private readonly video: HTMLVideoElement,
    private readonly onLost: () => void
  ) {}

  /**
   * Enciende la cámara. Si ya lo está, no hace nada.
   * @throws {Error} Si no hay cámara o se deniega el permiso.
   */
  public async start(): Promise<void> {
    if (this.stream) return;
    this.session += 1;
    const session = this.session;
    const stream = await getWebcamStream();

    if (session !== this.session) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    this.stream = stream;
    stream.getVideoTracks()[0].onended = () => {
      this.stop();
      this.onLost();
    };
    this.video.srcObject = stream;
    this.video.style.display = "block";
    void this.video.play().catch(() => undefined);
  }

  /**
   * Apaga la cámara.
   */
  public stop(): void {
    this.session += 1;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.video.srcObject = null;
    this.video.style.display = "none";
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
