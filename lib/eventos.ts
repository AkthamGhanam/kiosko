// Bus de eventos en memoria para avisar al panel /admin (SSE) que hubo un pedido o cambió el catálogo.
// Cada aviso lleva su cuenta: un panel solo recibe los de la suya.
import { EventEmitter } from "node:events";

const g = globalThis as unknown as { busKiosko?: EventEmitter };
export const bus = g.busKiosko ?? new EventEmitter();
bus.setMaxListeners(200);
g.busKiosko = bus;

export type Aviso = { cuenta: string; motivo: string; en: number };

export function avisarCambio(cuenta: string, motivo: string) {
  bus.emit("cambio", { cuenta, motivo, en: Date.now() } satisfies Aviso);
}
