/**
 * Activación del plan Pro con una clave de licencia de Polar.
 *
 * Al pagar, Polar entrega una clave al cliente. La app la activa y la revisa
 * con la API pública de Polar, que no necesita ningún secreto ni servidor
 * propio. Si la suscripción termina, Polar revoca la clave y Pro se desactiva.
 *
 * NOTA: la comprobación vive en el navegador, así que alguien con conocimientos
 * técnicos puede saltársela. Evitarlo del todo exigiría un servidor propio.
 *
 * API: https://polar.sh/docs/api-reference/customer-portal/license-keys/validate
 */

import { POLAR } from "@/config/constants";
import { clearLicense, getLicense, saveLicense } from "./usage";

/** Cada cuánto se vuelve a comprobar la clave con Polar. */
export const RECHECK_MS = 24 * 60 * 60 * 1000;

export type ActivationResult =
  { ok: true } | { ok: false; reason: "invalid" | "device-limit" | "network" };

/**
 * Indica si los pagos están configurados. Mientras no lo estén, Pro se anuncia
 * como próximo y no se puede activar.
 * @returns {boolean} true si hay enlace de pago y organización.
 */
export function isCheckoutReady(): boolean {
  return POLAR.checkoutUrl !== "" && POLAR.organizationId !== "";
}

/**
 * Llama a la API pública de licencias de Polar.
 * @param {string} action - Operación.
 * @param {Record<string, string>} body - Datos de la petición.
 * @returns {Promise<Response>} Respuesta de Polar.
 */
function callPolar(
  action: "activate" | "validate" | "deactivate",
  body: Record<string, string>
): Promise<Response> {
  return fetch(`${POLAR.apiUrl}/v1/customer-portal/license-keys/${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ organization_id: POLAR.organizationId, ...body }),
  });
}

/**
 * Traduce una respuesta fallida a un motivo para el usuario.
 * @param {number} status - Código HTTP.
 * @returns {ActivationResult} Resultado fallido.
 */
function failure(status: number): ActivationResult {
  // 404: no existe, revocada o caducada. 422: formato no válido.
  return { ok: false, reason: status === 404 || status === 422 ? "invalid" : "network" };
}

/**
 * Activa Pro en este navegador con la clave recibida al pagar.
 * @param {string} input - Clave introducida por el usuario.
 * @returns {Promise<ActivationResult>} Resultado de la activación.
 */
export async function activateLicense(input: string): Promise<ActivationResult> {
  const key = input.trim();
  if (!key || !isCheckoutReady()) return { ok: false, reason: "invalid" };

  try {
    const response = await callPolar("activate", { key, label: "SCREENREC (navegador)" });
    if (response.ok) {
      const activation = (await response.json()) as { id: string };
      saveLicense({ key, activationId: activation.id, checkedAt: Date.now() });
      return { ok: true };
    }
    if (response.status !== 403) return failure(response.status);

    // 403 tiene dos causas: la clave no lleva límite de dispositivos (basta con
    // validarla) o ya se alcanzó ese límite.
    const validation = await callPolar("validate", { key });
    if (!validation.ok) return failure(validation.status);
    const license = (await validation.json()) as { limit_activations: number | null };
    if (license.limit_activations !== null) return { ok: false, reason: "device-limit" };
    saveLicense({ key, activationId: null, checkedAt: Date.now() });
    return { ok: true };
  } catch (error) {
    console.warn("No se pudo contactar con Polar:", error);
    return { ok: false, reason: "network" };
  }
}

/**
 * Comprueba si la clave guardada sigue vigente y desactiva Pro si no lo está.
 *
 * Un fallo de red no quita Pro al momento: `isPro` concede un margen de días
 * desde la última comprobación correcta.
 *
 * @returns {Promise<boolean>} true si el estado de Pro cambió.
 */
export async function refreshLicense(): Promise<boolean> {
  const license = getLicense();
  if (!license || Date.now() - license.checkedAt < RECHECK_MS) return false;

  try {
    const response = await callPolar("validate", {
      key: license.key,
      ...(license.activationId ? { activation_id: license.activationId } : {}),
    });
    if (response.ok) {
      saveLicense({ ...license, checkedAt: Date.now() });
      return true;
    }
    if (response.status === 404) {
      clearLicense();
      return true;
    }
  } catch (error) {
    console.warn("No se pudo comprobar la licencia, se reintentará:", error);
  }
  return false;
}

/**
 * Quita Pro de este navegador y libera su plaza en Polar para otro dispositivo.
 * @returns {Promise<boolean>} true si la plaza quedó libre (o no ocupaba ninguna).
 */
export async function deactivateLicense(): Promise<boolean> {
  const license = getLicense();
  if (!license) return true;

  if (license.activationId) {
    try {
      const response = await callPolar("deactivate", {
        key: license.key,
        activation_id: license.activationId,
      });
      // 404: Polar ya no la tiene, así que tampoco ocupa plaza.
      if (!response.ok && response.status !== 404) return false;
    } catch {
      return false;
    }
  }
  clearLicense();
  return true;
}
