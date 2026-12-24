/**
 * Selector de opciones a la vista, para cuando son pocas y conviene compararlas.
 */

import { ICONS } from "@/config/constants";

interface SegmentedProps {
  /** Nombre del grupo; cada opción recibe el id `nombre-valor`. */
  name: string;
  /** Nombre del grupo para lectores de pantalla. */
  label: string;
  options: readonly { value: string; label: string; icon: string }[];
  value: string;
  onChange?: (value: string, option: HTMLElement) => void;
  className?: string;
}

export class Segmented {
  private container: HTMLDivElement;
  private inputs: HTMLInputElement[];

  constructor(props: SegmentedProps) {
    this.container = document.createElement("div");
    this.container.className = `segmented ${props.className ?? ""}`;
    this.container.setAttribute("role", "radiogroup");
    this.container.setAttribute("aria-label", props.label);
    this.container.innerHTML = props.options
      .map(
        ({ value, label, icon }) => `
      <label class="segmented-option">
        <input type="radio" id="${props.name}-${value}" name="${props.name}" value="${value}" />
        <span>${ICONS[icon]} ${label}</span>
      </label>`
      )
      .join("");

    this.inputs = [...this.container.querySelectorAll("input")];
    this.inputs.forEach((input) =>
      input.addEventListener("change", () => props.onChange?.(input.value, input.parentElement!))
    );
    this.setValue(props.value);
  }

  public getElement(): HTMLDivElement {
    return this.container;
  }

  public getValue(): string {
    return this.inputs.find((input) => input.checked)?.value ?? "";
  }

  public setValue(value: string): void {
    this.inputs.forEach((input) => (input.checked = input.value === value));
  }

  public setDisabled(disabled: boolean): void {
    this.inputs.forEach((input) => (input.disabled = disabled));
    this.container.classList.toggle("disabled", disabled);
  }
}
