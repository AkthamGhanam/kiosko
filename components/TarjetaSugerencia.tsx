"use client";
import { AnimatePresence, motion } from "framer-motion";
import { useKiosko } from "@/lib/cliente/store";
import { aceptarSugerencia, rechazarSugerencia } from "@/lib/cliente/orquestador";
import { useTextos } from "@/lib/cliente/textos";
import { formatoTotales, subtotalCents, totales } from "@/lib/dinero";
import { formatoCantidad } from "@/lib/unidades";

/** Lo que el asistente recomienda, listo para agregar con un toque. */
export function TarjetaSugerencia() {
  const sugerencia = useKiosko((e) => e.sugerencia);
  const productos = useKiosko((e) => e.productos);
  const tx = useTextos();
  const lineas = sugerencia.flatMap((s) => {
    const p = productos.find((x) => x.id === s.productoId);
    return p ? [{ ...s, p, moneda: p.moneda, subtotalCents: subtotalCents(s.cantidad, p.precioCents) }] : [];
  });
  return (
    <AnimatePresence>
      {lineas.length > 0 && (
        <motion.div
          key="sugerencia"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 10 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          className="pointer-events-auto w-full rounded-2xl border border-linea bg-panel p-3.5"
        >
          <p className="px-1 pb-2.5 text-[0.65rem] font-semibold uppercase tracking-[0.25em] text-texto-3">{tx.recomendacion}</p>
          <ul className="sin-scroll flex gap-2 overflow-x-auto pb-3">
            {lineas.map((l) => (
              <li key={l.productoId} className="flex shrink-0 flex-col rounded-xl border border-linea px-3 py-2">
                <span className="max-w-36 truncate text-sm font-semibold">{l.p.nombre}</span>
                <span className="tabular text-xs text-texto-3">{formatoCantidad(l.cantidad, l.p.unidad)}</span>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-2">
            <motion.button whileTap={{ scale: 0.97 }} onClick={rechazarSugerencia} className="h-12 rounded-xl border border-linea px-4 text-sm font-medium text-texto-2">
              {tx.noGracias}
            </motion.button>
            <motion.button whileTap={{ scale: 0.97 }} onClick={aceptarSugerencia} className="flex h-12 flex-1 items-center justify-between rounded-xl bg-claro px-4 text-sm font-semibold text-sobre">
              <span>{tx.agregarTodo}</span>
              <span className="tabular">{formatoTotales(totales(lineas))}</span>
            </motion.button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
