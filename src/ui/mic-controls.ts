/**
 * Micrófono: interruptor, selector de dispositivo y medidor de nivel.
 */

import { MicMonitor, type MicStatus } from "@/core";
import { DEFAULT_CONFIG, ICONS } from "@/config/constants";
import { Select } from "./components/Select";
import { Toggle } from "./components/Toggle";

const BAR_COUNT = 20;

const STATUS_TEXT: Record<MicStatus, string> = {
  hearing: "Se te oye",
  silent: "No se detecta sonido. Habla o revisa el micrófono.",
  lost: "El micrófono se ha desconectado.",
};

interface MicControlsHandlers {
  /** Se ha encendido o apagado. */
  onChange: () => void;
  /** No se puede usar: el interruptor ya se ha apagado. */
  onError: (message: string) => void;
}

export class MicControls {
  private readonly toggle: Toggle;
  private readonly deviceSelect: Select;
  private readonly monitor: MicMonitor;
  private readonly bars: HTMLElement[];
  private readonly options = document.getElementById("micOptions")!;
  private readonly status = document.getElementById("micStatus")!;
  private listening = true;
  private running = false;

  constructor(private readonly handlers: MicControlsHandlers) {
    this.toggle = new Toggle({
      id: "includeMic",
      label: `<span class="label-icon">${ICONS.mic}</span>Micrófono`,
      labelAsHtml: true,
      checked: DEFAULT_CONFIG.includeMic,
      onChange: () => this.update(),
    });
    this.deviceSelect = new Select({
      id: "micDeviceSelect",
      label: "Dispositivo",
      options: [{ value: "", label: "Predeterminado" }],
      onChange: () => void this.listen(),
    });
    document.getElementById("micToggleWrapper")!.replaceWith(this.toggle.getElement());
    document.getElementById("micDevice")!.replaceWith(this.deviceSelect.getElement());

    const container = document.getElementById("micBars")!;
    this.bars = Array.from({ length: BAR_COUNT }, () =>
      container.appendChild(document.createElement("i"))
    );

    this.monitor = new MicMonitor({
      onLevel: (level) => {
        const lit = Math.round(level * BAR_COUNT);
        this.bars.forEach((bar, i) => bar.classList.toggle("on", i < lit));
      },
      onStatus: (status) => this.setStatus(STATUS_TEXT[status], status !== "hearing"),
    });

    // Conectar o quitar un micrófono actualiza la lista.
    navigator.mediaDevices?.addEventListener?.("devicechange", () => {
      if (this.running) void this.refreshDevices();
    });
  }

  /**
   * Indica si hay que grabar el micrófono.
   * @returns {boolean} true si está activado.
   */
  public isEnabled(): boolean {
    return this.toggle.getChecked();
  }

  /**
   * Micrófono elegido.
   * @returns {string | undefined} Identificador, o undefined para el predeterminado.
   */
  public getDeviceId(): string | undefined {
    return this.deviceSelect.getValue() || undefined;
  }

  public setDisabled(disabled: boolean): void {
    this.toggle.setDisabled(disabled);
    this.deviceSelect.setDisabled(disabled);
  }

  /**
   * Suelta el micrófono cuando el medidor no se ve y lo retoma al volver.
   * @param {boolean} listening - true si el medidor está a la vista.
   */
  public setListening(listening: boolean): void {
    if (listening === this.listening) return;
    this.listening = listening;
    this.update();
  }

  /**
   * Aplica el estado del interruptor.
   */
  private update(): void {
    const enabled = this.isEnabled();
    this.options.style.display = enabled ? "grid" : "none";
    this.handlers.onChange();

    if (enabled && this.listening) {
      void this.listen();
    } else {
      this.running = false;
      this.monitor.stop();
    }
  }

  /**
   * Pide el micrófono y enciende el medidor.
   *
   * El permiso se resuelve aquí, al configurar: si se pidiera al empezar a
   * grabar, el aviso podría quedar oculto tras la pestaña compartida.
   */
  private async listen(): Promise<void> {
    this.running = true;
    this.setStatus("Conectando…");
    try {
      await this.monitor.start(this.getDeviceId());
      if (!this.running) return;
      this.setStatus("Di algo para probarlo");
      await this.refreshDevices();
    } catch (error) {
      if (!this.running) return;
      this.toggle.setChecked(false);
      this.update();
      this.handlers.onError((error as Error).message);
    }
  }

  /**
   * Rellena el selector. Los nombres solo se conocen con el permiso concedido.
   */
  private async refreshDevices(): Promise<void> {
    const devices = (await navigator.mediaDevices.enumerateDevices?.().catch(() => [])) ?? [];
    // «default» y «communications» son alias que Chrome añade a la lista.
    const inputs = devices.filter(
      ({ kind, deviceId }) =>
        kind === "audioinput" && deviceId && !["default", "communications"].includes(deviceId)
    );
    const chosen = this.deviceSelect.getValue();

    this.deviceSelect.setOptions([
      { value: "", label: "Predeterminado" },
      ...inputs.map(({ deviceId, label }, i) => ({
        value: deviceId,
        label: label || `Micrófono ${i + 1}`,
      })),
    ]);
    this.deviceSelect.setValue(inputs.some(({ deviceId }) => deviceId === chosen) ? chosen : "");
    // Con un único micrófono no hay nada que elegir.
    this.deviceSelect.getElement().style.display = inputs.length > 1 ? "" : "none";
  }

  /**
   * Escribe el estado junto al medidor.
   * @param {string} text - Mensaje.
   * @param {boolean} [warning] - true si requiere atención.
   */
  private setStatus(text: string, warning = false): void {
    this.status.textContent = text;
    this.status.classList.toggle("warning", warning);
  }
}
