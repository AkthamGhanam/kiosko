"use client";
import { useEffect, useMemo } from "react";
import { AnimatePresence, motion, useAnimationControls } from "framer-motion";
import { fijar, useKiosko } from "@/lib/cliente/store";
import { cambiarCantidad, confirmarTactil } from "@/lib/cliente/orquestador";
import { useTextos } from "@/lib/cliente/textos";
import { rgbTexto } from "@/lib/cliente/tema";
import { formatoDinero, formatoTotales, subtotalCents, totales } from "@/lib/dinero";
import { formatoCantidad, reglaDe, unidadCorta } from "@/lib/unidades";

export function Carrito({ ocultarVacio = false }: { ocultarVacio?: boolean }) {
  const carrito = useKiosko((e) => e.carrito);
  const productos = useKiosko((e) => e.productos);
  const ultimo = useKiosko((e) => e.ultimoAgregado);
  const esperando = useKiosko((e) => e.esperandoConfirmacion);
  const ocupado = useKiosko((e) => e.estado === "pensando");
  const abierto = useKiosko((e) => e.carritoAbierto);
  const tx = useTextos();
  const setAbierto = (v: boolean | ((a: boolean) => boolean)) => fijar((e) => ({ carritoAbierto: typeof v === "function" ? v(e.carritoAbierto) : v }));
  const pulso = useAnimationControls();
  const luz = rgbTexto(); // resaltado con el color del texto: se ve igual sobre un fondo claro que sobre uno oscuro

  const lineas = useMemo(() => {
    const porId = new Map(productos.map((p) => [p.id, p]));
    return carrito.flatMap((i) => {
      const p = porId.get(i.productoId);
      return p ? [{ ...i, p, moneda: p.moneda, subtotalCents: subtotalCents(i.cantidad, p.precioCents) }] : [];
    });
  }, [carrito, productos]);
  const total = formatoTotales(totales(lineas));

  useEffect(() => {
    if (carrito.length) void pulso.start({ scale: [1, 1.03, 1], transition: { duration: 0.35 } });
    if (!carrito.length) setAbierto(false);
  }, [carrito, pulso]);

  if (ocultarVacio && !lineas.length) return null;
  return (
    <div className="pointer-events-auto relative px-5 pb-3">
      {/* detalle expandible */}
      <AnimatePresence>
        {abierto && lineas.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 12, height: 0 }}
            animate={{ opacity: 1, y: 0, height: "auto" }}
            exit={{ opacity: 0, y: 12, height: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="mb-2 overflow-hidden rounded-2xl border border-linea bg-panel"
          >
            <ul className="sin-scroll max-h-[24vh] divide-y divide-linea overflow-y-auto">
              {lineas.map((l) => {
                const regla = reglaDe(l.p.unidad);
                const tope = l.p.stockMil === null ? regla.max : Math.min(regla.max, l.p.stockMil);
                return (
                  <li key={l.productoId} className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{l.p.nombre}</p>
                      <p className="tabular text-xs text-texto-3">
                        {formatoDinero(l.p.precioCents, l.p.moneda)} / {unidadCorta(l.p.unidad)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <Mini etiqueta={tx.menos} onClick={() => cambiarCantidad(l.p, l.cantidad - regla.paso)}>
                        −
                      </Mini>
                      <span className="tabular w-16 text-center text-sm font-semibold">{formatoCantidad(l.cantidad, l.p.unidad)}</span>
                      <Mini etiqueta={tx.mas} onClick={() => cambiarCantidad(l.p, Math.min(tope, l.cantidad + regla.paso))}>
                        +
                      </Mini>
                    </div>
                    <span className="tabular w-20 text-right text-sm font-semibold">{formatoDinero(l.subtotalCents, l.moneda)}</span>
                  </li>
                );
              })}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div animate={pulso} className="flex items-center gap-3 rounded-2xl border border-linea bg-panel p-2 pl-4">
        <button onClick={() => setAbierto((a) => !a)} disabled={!lineas.length} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-expanded={abierto}>
          <div className="sin-scroll flex min-w-0 flex-1 gap-1.5 overflow-x-auto py-1">
            {lineas.length === 0 && <span className="px-1 text-sm text-texto-3">{tx.pedidoVacio}</span>}
            <AnimatePresence initial={false}>
              {lineas.map((l) => (
                <motion.span
                  layout
                  key={l.productoId}
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1, backgroundColor: l.productoId === ultimo ? [`rgba(${luz}, 0.3)`, `rgba(${luz}, 0.06)`] : `rgba(${luz}, 0.06)` }}
                  exit={{ opacity: 0, scale: 0.8 }}
                  transition={{ duration: 0.25, backgroundColor: { duration: 1.2 } }}
                  className="flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs"
                >
                  <span className="tabular font-semibold">{formatoCantidad(l.cantidad, l.p.unidad)}</span>
                  <span className="max-w-28 truncate text-texto-2">{l.p.nombre}</span>
                </motion.span>
              ))}
            </AnimatePresence>
          </div>
          {lineas.length > 0 && (
            <div className="shrink-0 text-right leading-tight">
              <div className="text-[0.62rem] uppercase tracking-[0.2em] text-texto-3">{tx.total}</div>
              <motion.div key={total} initial={{ y: -4, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.2 }} className="tabular text-lg font-semibold">
                {total}
              </motion.div>
            </div>
          )}
        </button>
        <motion.button
          whileTap={{ scale: 0.96 }}
          disabled={!lineas.length || ocupado}
          onClick={() => void confirmarTactil()}
          className={`shrink-0 rounded-xl px-5 py-3.5 text-sm font-semibold transition-colors disabled:opacity-40 ${esperando ? "bg-claro text-sobre" : "border border-linea text-texto"}`}
        >
          {tx.confirmar}
        </motion.button>
      </motion.div>
    </div>
  );
}

function Mini({ children, onClick, etiqueta }: { children: React.ReactNode; onClick: () => void; etiqueta: string }) {
  return (
    <button onClick={onClick} aria-label={etiqueta} className="grid h-9 w-9 place-items-center rounded-full border border-linea bg-panel-2 text-lg font-medium active:scale-90">
      {children}
    </button>
  );
}
