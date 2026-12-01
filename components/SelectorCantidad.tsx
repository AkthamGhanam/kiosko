"use client";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { ProductoCliente } from "@/lib/cliente/tipos";
import { formatoDinero, subtotalCents } from "@/lib/dinero";
import { formatoCantidad, reglaDe, unidadCorta } from "@/lib/unidades";
import { agregarTactil } from "@/lib/cliente/orquestador";
import { useKiosko } from "@/lib/cliente/store";
import { useTextos } from "@/lib/cliente/textos";
import { Inicial } from "./Inicial";

/** Elegir cuánto llevar de un producto, en la unidad en que esa empresa lo vende. */
export function SelectorCantidad({ producto, onCerrar }: { producto: ProductoCliente | null; onCerrar: () => void }) {
  const tx = useTextos();
  const regla = producto ? reglaDe(producto.unidad) : null;
  const [cantidad, setCantidad] = useState(0);
  const yaEnCarrito = useKiosko((e) => (producto ? e.carrito.find((i) => i.productoId === producto.id)?.cantidad ?? 0 : 0));
  useEffect(() => {
    if (producto) setCantidad(reglaDe(producto.unidad).min);
  }, [producto]);

  const disponible = producto?.stockMil === null || !producto ? null : Math.max(0, producto.stockMil - yaEnCarrito);
  const excede = disponible !== null && cantidad > disponible;

  return (
    <AnimatePresence>
      {producto && regla && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm landscape:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onCerrar}>
          <motion.div
            role="dialog"
            aria-label={producto.nombre}
            className="w-full max-w-xl rounded-t-3xl border border-linea bg-panel p-6 pb-8 landscape:rounded-3xl"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 340, damping: 36 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-4">
              <Inicial nombre={producto.nombre} className="h-16 w-16 text-2xl" />
              <div className="min-w-0">
                {producto.categoria && <p className="text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-texto-3">{producto.categoria}</p>}
                <h2 className="text-xl font-semibold leading-tight">{producto.nombre}</h2>
                <p className="tabular text-sm text-texto-2">
                  {formatoDinero(producto.precioCents, producto.moneda)} / {unidadCorta(producto.unidad)}
                  {disponible !== null && ` · ${tx.disponible} ${formatoCantidad(disponible, producto.unidad)}`}
                </p>
              </div>
            </div>
            {producto.descripcion && <p className="mt-3 line-clamp-3 text-sm text-texto-2">{producto.descripcion}</p>}

            <div className="mt-6 flex items-center justify-between gap-4">
              <BotonRedondo onClick={() => setCantidad((c) => Math.max(regla.min, c - regla.paso))} etiqueta={tx.menos}>
                −
              </BotonRedondo>
              <div className="text-center">
                <motion.div key={cantidad} initial={{ opacity: 0.4, y: 3 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15 }} className="tabular text-4xl font-semibold">
                  {formatoCantidad(cantidad, producto.unidad)}
                </motion.div>
                <div className="tabular mt-1 text-base text-texto-2">{formatoDinero(subtotalCents(Math.max(1, cantidad), producto.precioCents), producto.moneda)}</div>
              </div>
              <BotonRedondo onClick={() => setCantidad((c) => Math.min(regla.max, c + regla.paso))} etiqueta={tx.mas}>
                +
              </BotonRedondo>
            </div>

            <div className="mt-5 flex gap-2">
              {regla.rapidos.map((r) => (
                <button key={r} onClick={() => setCantidad(r)} className={`tabular flex-1 rounded-xl py-3 text-sm font-semibold transition-colors ${cantidad === r ? "bg-claro text-fondo" : "border border-linea text-texto-2"}`}>
                  {formatoCantidad(r, producto.unidad)}
                </button>
              ))}
            </div>

            <p className={`mt-4 text-center text-sm text-aviso ${excede ? "" : "invisible"}`}>
              {tx.soloQuedan} {formatoCantidad(disponible ?? 0, producto.unidad)}
            </p>

            <div className="mt-3 flex gap-3">
              <button onClick={onCerrar} className="h-14 flex-1 rounded-2xl border border-linea font-medium text-texto-2">
                {tx.cancelar}
              </button>
              <button
                disabled={excede}
                onClick={() => {
                  agregarTactil(producto, cantidad);
                  onCerrar();
                }}
                className="h-14 flex-[2] rounded-2xl bg-claro text-base font-semibold text-fondo transition-opacity disabled:opacity-40"
              >
                {tx.agregar}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function BotonRedondo({ children, onClick, etiqueta }: { children: React.ReactNode; onClick: () => void; etiqueta: string }) {
  return (
    <motion.button whileTap={{ scale: 0.92 }} onClick={onClick} aria-label={etiqueta} className="grid h-14 w-14 place-items-center rounded-full border border-linea bg-panel-2 text-2xl font-medium">
      {children}
    </motion.button>
  );
}
