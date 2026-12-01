// Llamadas al servidor de ANA-AI con la sesión de la cuenta. El servidor saca la cuenta del token
// (nunca de la URL), así que estas rutas solo devuelven los datos de quien inició sesión.
//   GET /empresa/search/<cuenta>      ficha de la empresa y del asistente
//   GET /inventario/search/<cuenta>   inventario completo
//   PUT /inventario/update/<cuenta>   reemplaza el inventario (para descontar lo vendido)
import { ANA } from "./config";
import type { Sesion } from "./sesion";

export class ErrorAna extends Error {
  constructor(public estado: number, mensaje: string) {
    super(mensaje);
  }
}

async function pedir(sesion: Sesion, ruta: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${ANA.api}${ruta}/${encodeURIComponent(sesion.cuenta)}`, {
    ...init,
    headers: { Authorization: `Bearer ${sesion.token}`, "ngrok-skip-browser-warning": "true", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(ANA.timeoutMs),
    cache: "no-store",
  });
}

/** JSON de la ruta, null si la cuenta todavía no tiene ese dato (404). Lanza ErrorAna en lo demás. */
async function leer(sesion: Sesion, ruta: string): Promise<unknown | null> {
  const res = await pedir(sesion, ruta);
  if (res.status === 404) return null;
  if (!res.ok) throw new ErrorAna(res.status, `ANA respondió ${res.status} en ${ruta}`);
  return res.json();
}

export const traerFicha = (sesion: Sesion) => leer(sesion, "/empresa/search");

/** Inventario tal como lo guarda ANA: { companies: [{ name_company, sector, details, inventory: [...] }] } */
export type InventarioAna = { companies?: { inventory?: Record<string, unknown>[]; [k: string]: unknown }[] };

export const traerInventario = (sesion: Sesion) => leer(sesion, "/inventario/search") as Promise<InventarioAna | null>;

export async function guardarInventario(sesion: Sesion, inventario: InventarioAna): Promise<void> {
  const res = await pedir(sesion, "/inventario/update", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(inventario) });
  if (!res.ok) throw new ErrorAna(res.status, `ANA respondió ${res.status} al guardar el inventario`);
}

// ---------- productos del inventario ----------

export type ProductoAna = {
  idAna: string;
  nombre: string;
  categoria: string;
  descripcion: string;
  unidad: string;
  moneda: string;
  /** null: sin precio numérico ("A consultar"); no se vende en el kiosko. */
  precioCents: number | null;
  /** null: el inventario no lleva existencias de este producto. */
  stockMil: number | null;
};

const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

/** "12.000", "$ 1.234,50", "12,5" -> número. null si no hay un número. Mismo criterio que el panel. */
export function aNumero(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let n = texto(v).replace(/[^\d.,-]/g, "");
  if (!/\d/.test(n)) return null;
  const punto = n.lastIndexOf(".");
  const coma = n.lastIndexOf(",");
  if (punto > -1 && coma > -1) n = coma > punto ? n.replace(/\./g, "").replace(",", ".") : n.replace(/,/g, "");
  else if (coma > -1) n = /^-?\d{1,3}(,\d{3})+$/.test(n) ? n.replace(/,/g, "") : n.replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(n)) n = n.replace(/\./g, "");
  const x = Number(n);
  return Number.isFinite(x) ? x : null;
}

/** Lista plana de productos vendibles a partir del JSON del inventario. */
export function productosDe(inventario: InventarioAna | null): ProductoAna[] {
  const vistos = new Map<string, ProductoAna>();
  for (const compania of inventario?.companies ?? []) {
    for (const p of compania?.inventory ?? []) {
      const nombre = texto(p.item);
      if (!nombre) continue;
      const idAna = texto(p.id) || `nombre:${nombre.toLowerCase()}`;
      const precio = aNumero(p.price);
      const stock = aNumero(p.stock);
      vistos.set(idAna, {
        idAna,
        nombre,
        categoria: texto(p.category),
        descripcion: texto(p.description),
        unidad: texto(p.unit) || "unidad",
        moneda: texto(p.coin),
        precioCents: precio !== null && precio >= 0 ? Math.round(precio * 100) : null,
        stockMil: stock !== null ? Math.max(0, Math.round(stock * 1000)) : null,
      });
    }
  }
  return [...vistos.values()];
}
