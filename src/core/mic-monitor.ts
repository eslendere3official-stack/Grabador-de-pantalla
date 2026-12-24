/**
 * Escucha del micrófono para el medidor de nivel.
 *
 * Usa su propia captura, aparte de la del grabador, así que se puede comprobar
 * que se oye antes de empezar y durante toda la grabación. No graba nada.
 */

import { getMicStream } from "./stream";

/** "silent": lleva un rato sin captar nada. "lost": se ha desconectado. */
export type MicStatus = "hearing" | "silent" | "lost";

/** Por debajo de este nivel (0 a 1) se considera silencio. */
const SILENCE_LEVEL = 0.2;
/** Tiempo sin sonido antes de avisar. */
const SILENCE_MS = 4000;

interface MicMonitorHandlers {
  onLevel: (level: number) => void;
  onStatus: (status: MicStatus) => void;
}

export class MicMonitor {
  private stream: MediaStream | null = null;
  private context: AudioContext | null = null;
  private frame = 0;
  private status: MicStatus | null = null;
  /** Cambia en cada arranque o parada, para descartar permisos que llegan tarde. */
  private session = 0;

  constructor(private readonly handlers: MicMonitorHandlers) {}

  /**
   * Empieza a escuchar.
   * @param {string} [deviceId] - Micrófono elegido; sin él, el predeterminado.
   * @throws {Error} Si no hay micrófono o se deniega el permiso.
   */
  public async start(deviceId?: string): Promise<void> {
    this.stop();
    const session = this.session;
    const stream = await getMicStream(deviceId);

    if (session !== this.session) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    this.stream = stream;
    const track = stream.getAudioTracks()[0];
    if (track) track.onended = () => this.handleLost();
    this.measure(stream);
  }

  /**
   * Deja de escuchar y suelta el micrófono.
   */
  public stop(): void {
    this.session += 1;
    cancelAnimationFrame(this.frame);
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    void this.context?.close().catch(() => undefined);
    this.context = null;
    this.status = null;
    this.handlers.onLevel(0);
  }

  /**
   * El dispositivo se ha desconectado o se ha retirado el permiso.
   */
  private handleLost(): void {
    this.stop();
    this.setStatus("lost");
  }

  /**
   * Avisa solo cuando el estado cambia.
   * @param {MicStatus} status - Estado nuevo.
   */
  private setStatus(status: MicStatus): void {
    if (status === this.status) return;
    this.status = status;
    this.handlers.onStatus(status);
  }

  /**
   * Mide el volumen en cada fotograma. Con la pestaña oculta se detiene sola.
   * @param {MediaStream} stream - Captura del micrófono.
   */
  private measure(stream: MediaStream): void {
    // Sin AudioContext no hay medidor, pero el micrófono se graba igual.
    if (typeof AudioContext === "undefined") return;

    const context = new AudioContext();
    this.context = context;
    // Algunos navegadores lo crean en pausa.
    void context.resume().catch(() => undefined);
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);

    const samples = new Float32Array(analyser.fftSize);
    let lastSound = performance.now();
    let level = 0;

    const read = (now: number): void => {
      this.frame = requestAnimationFrame(read);
      analyser.getFloatTimeDomainData(samples);
      const rms = Math.sqrt(samples.reduce((sum, s) => sum + s * s, 0) / samples.length);
      // De -60 dB (silencio) a -10 dB (voz fuerte), que es como lo oímos.
      const target = Math.min(1, Math.max(0, (20 * Math.log10(rms || 1e-6) + 60) / 50));
      // Sube al instante y baja poco a poco, para que se pueda leer.
      level = Math.max(target, level * 0.9);
      this.handlers.onLevel(level);

      if (target > SILENCE_LEVEL) {
        lastSound = now;
        this.setStatus("hearing");
      } else if (now - lastSound > SILENCE_MS) {
        this.setStatus("silent");
      }
    };
    this.frame = requestAnimationFrame(read);
  }
}
