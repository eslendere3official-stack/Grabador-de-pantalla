/**
 * Funciones de detección de capacidades del navegador para SCREENREC
 */

import { VIDEO_FORMATS } from "@/config/constants";
import type { ResolvedFormat } from "@/types";

/**
 * Detecta si el navegador soporta la API getDisplayMedia.
 * @returns {boolean} True si está soportado.
 */
export function isDisplayMediaSupported(): boolean {
  return !!navigator.mediaDevices?.getDisplayMedia;
}

/**
 * Detecta si el navegador soporta MediaRecorder.
 * @returns {boolean} True si está soportado.
 */
export function isMediaRecorderSupported(): boolean {
  return !!window.MediaRecorder;
}

/**
 * Detecta si el navegador soporta la API Canvas captureStream.
 * @returns {boolean} True si está soportado.
 */
export function isCanvasCaptureStreamSupported(): boolean {
  return !!HTMLCanvasElement.prototype.captureStream;
}

/**
 * Detecta si el navegador soporta AudioContext.
 * @returns {boolean} True si está soportado.
 */
export function isAudioContextSupported(): boolean {
  return !!window.AudioContext;
}

/**
 * Detecta el mejor formato de video soportado por el navegador.
 * @returns {{ mimeType: string; ext: string; label: string }} Mejor formato soportado.
 */
export function detectBestFormat(): { mimeType: string; ext: string; label: string } {
  for (const format of VIDEO_FORMATS) {
    if (MediaRecorder.isTypeSupported(format.mimeType)) {
      return format;
    }
  }
  // Fallback a WebM si no se encuentra nada
  return VIDEO_FORMATS.find((f) => f.ext === "webm")!;
}

/**
 * Indica si un formato concreto (por extensión) está soportado.
 * @param {("mp4"|"webm")} ext - Extensión deseada.
 * @returns {boolean} True si hay algún mimeType soportado para esa extensión.
 */
export function isFormatSupported(ext: "mp4" | "webm"): boolean {
  return VIDEO_FORMATS.some(
    (format) => format.ext === ext && MediaRecorder.isTypeSupported(format.mimeType)
  );
}

/**
 * Resuelve el formato de salida a partir del preferido, con fallback inteligente.
 *
 * Si el formato pedido no está soportado por el navegador, se devuelve el mejor
 * formato disponible marcando `fellBack: true` para poder avisar en la interfaz.
 *
 * @param {("mp4"|"webm")} preferred - Formato solicitado por el usuario.
 * @returns {ResolvedFormat} Formato definitivo a usar.
 */
export function resolveFormat(preferred: "mp4" | "webm"): ResolvedFormat {
  const match = VIDEO_FORMATS.find(
    (format) => format.ext === preferred && MediaRecorder.isTypeSupported(format.mimeType)
  );

  if (match) {
    return { ...match, ext: match.ext as "mp4" | "webm", fellBack: false };
  }

  const best = detectBestFormat();
  return {
    ...best,
    ext: best.ext as "mp4" | "webm",
    fellBack: best.ext !== preferred,
  };
}

/**
 * Indica si se está usando un móvil o tablet.
 *
 * En "ver como ordenador" el navegador se presenta como si fuera de escritorio:
 * - iPhone y iPad dicen ser un Mac, pero ningún Mac tiene pantalla táctil.
 * - Android dice ser Linux. Se reconoce porque se maneja con el dedo y no ofrece
 *   la captura de pantalla. Un portátil táctil sí la ofrece, y no se bloquea.
 *
 * @returns {boolean} true si el dispositivo es móvil o tablet.
 */
export function isMobileDevice(): boolean {
  try {
    const nav = navigator as Navigator & { userAgentData?: { mobile?: boolean } };
    if (nav.userAgentData?.mobile) return true;

    const ua = nav.userAgent ?? "";
    if (/Android|iPhone|iPad|iPod|IEMobile|Opera Mini|Tablet;|Silk/i.test(ua)) return true;

    const touch = (nav.maxTouchPoints ?? 0) > 1;
    if (/Macintosh/i.test(ua) && touch) return true;

    return touch && !isDisplayMediaSupported() && window.matchMedia("(pointer: coarse)").matches;
  } catch {
    return false;
  }
}

/**
 * Indica si el dispositivo puede grabar la pantalla realmente.
 * @returns {boolean} true si la captura de pantalla es posible.
 */
export function canCaptureScreen(): boolean {
  return isDisplayMediaSupported() && !isMobileDevice();
}

/**
 * Indica si el navegador puede capturar el audio del sistema o de una pestaña.
 *
 * Firefox y Safari no lo permiten y no hay forma directa de preguntarlo. Se
 * deduce de `suppressLocalAudioPlayback`, una opción de esa misma captura que
 * solo existe en los navegadores que la admiten.
 *
 * @returns {boolean} false si se sabe que no es posible.
 */
export function canCaptureSystemAudio(): boolean {
  const supported = navigator.mediaDevices?.getSupportedConstraints?.();
  if (!supported) return true;
  return "suppressLocalAudioPlayback" in supported;
}

/**
 * Verifica si el navegador soporta todas las APIs necesarias para SCREENREC.
 * @returns {boolean} True si todo está soportado.
 */
export function isBrowserSupported(): boolean {
  return (
    isDisplayMediaSupported() && isMediaRecorderSupported() && isCanvasCaptureStreamSupported()
  );
}

/**
 * Obtiene información detallada sobre el soporte del navegador.
 * @returns {Record<string, boolean>} Objeto con el estado de cada API.
 */
export function getBrowserSupportInfo(): Record<string, boolean> {
  return {
    displayMedia: isDisplayMediaSupported(),
    mediaRecorder: isMediaRecorderSupported(),
    canvasCaptureStream: isCanvasCaptureStreamSupported(),
    audioContext: isAudioContextSupported(),
  };
}
