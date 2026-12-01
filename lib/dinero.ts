// Toda la aritmética de dinero es en centavos enteros. La moneda es la que cada empresa
// escribió en su inventario ("USD", "COP", "Bs", o nada): el kiosko no asume ninguna.

/** Subtotal en centavos de `mil` milésimas de unidad a `precioCents` por unidad, redondeado al centavo. */
export function subtotalCents(mil: number, precioCents: number): number {
  if (!Number.isInteger(mil) || mil <= 0) throw new Error("Cantidad inválida");
  if (!Number.isInteger(precioCents) || precioCents < 0) throw new Error("Precio inválido");
  return Math.round((mil * precioCents) / 1000);
}

export type Total = { moneda: string; cents: number };

/** Suma por moneda: si el inventario mezcla monedas, no se suman peras con manzanas. */
export function totales(lineas: { moneda: string; subtotalCents: number }[]): Total[] {
  const m = new Map<string, number>();
  for (const l of lineas) m.set(l.moneda, (m.get(l.moneda) ?? 0) + l.subtotalCents);
  return [...m.entries()].map(([moneda, cents]) => ({ moneda, cents }));
}

const ES_DOLAR = /^(usd|us\$|\$|dolar|dolares|dólar|dólares)$/i;

export function formatoDinero(cents: number, moneda = ""): string {
  const n = cents / 100;
  const m = moneda.trim();
  if (ES_DOLAR.test(m)) return `$${n.toFixed(2)}`;
  // otras monedas: sin decimales cuando el monto es redondo ("12.000 COP"), con dos si no ("120,50 Bs")
  const decimales = Number.isInteger(n) ? 0 : 2;
  const cifra = n.toLocaleString("es", { minimumFractionDigits: decimales, maximumFractionDigits: decimales, useGrouping: "always" } as Intl.NumberFormatOptions);
  return m ? `${cifra} ${m}` : cifra;
}

export function formatoTotales(ts: Total[]): string {
  return ts.length ? ts.map((t) => formatoDinero(t.cents, t.moneda)).join(" + ") : formatoDinero(0);
}

/** Lee el campo `totales` de un pedido guardado (JSON). */
export function leerTotales(json: string): Total[] {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.filter((t) => t && typeof t.cents === "number").map((t) => ({ moneda: String(t.moneda ?? ""), cents: t.cents })) : [];
  } catch {
    return [];
  }
}
