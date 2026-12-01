"use client";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useKiosko } from "@/lib/cliente/store";
import { useTextos } from "@/lib/cliente/textos";
import type { ProductoCliente } from "@/lib/cliente/tipos";
import { formatoDinero } from "@/lib/dinero";
import { formatoCantidad, reglaDe, unidadCorta } from "@/lib/unidades";
import { SelectorCantidad } from "./SelectorCantidad";
import { Inicial } from "./Inicial";

const TODAS = "__todas__";

export function Catalogo() {
  const productos = useKiosko((e) => e.productos);
  const carrito = useKiosko((e) => e.carrito);
  const pedida = useKiosko((e) => e.categoriaMenu);
  const tx = useTextos();
  const [cat, setCat] = useState(TODAS);
  const [elegido, setElegido] = useState<ProductoCliente | null>(null);

  // el asistente abre el menú en la categoría de lo que el cliente nombró
  useEffect(() => {
    setCat(pedida ?? TODAS);
  }, [pedida]);

  const categorias = useMemo(() => [TODAS, ...new Set(productos.map((p) => p.categoria).filter(Boolean))], [productos]);
  const visibles = cat === TODAS ? productos : productos.filter((p) => p.categoria === cat);
  const enCarrito = new Map(carrito.map((i) => [i.productoId, i.cantidad]));

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      {categorias.length > 2 && (
        <div className="sin-scroll flex gap-2 overflow-x-auto px-5 pb-3 pt-1">
          {categorias.map((c) => (
            <button key={c} onClick={() => setCat(c)} className={`relative shrink-0 rounded-full px-4 py-2 text-sm font-medium transition-colors ${cat === c ? "text-fondo" : "border border-linea text-texto-2"}`}>
              {cat === c && <motion.span layoutId="chip" className="absolute inset-0 rounded-full bg-claro" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
              <span className="relative">{c === TODAS ? tx.todo : c}</span>
            </button>
          ))}
        </div>
      )}

      <div className="sin-scroll grid min-h-0 flex-1 auto-rows-max grid-cols-2 gap-3 overflow-y-auto px-5 pb-4 sm:grid-cols-3">
        <AnimatePresence mode="popLayout">
          {visibles.map((p) => {
            const regla = reglaDe(p.unidad);
            const agotado = p.stockMil !== null && p.stockMil < regla.min;
            const poco = p.stockMil !== null && !agotado && p.stockMil < regla.min * 5;
            const c = enCarrito.get(p.id);
            return (
              <motion.button
                layout
                key={p.id}
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                whileTap={{ scale: 0.97 }}
                transition={{ duration: 0.2 }}
                disabled={agotado}
                onClick={() => setElegido(p)}
                className={`relative flex flex-col gap-2 rounded-2xl border bg-panel p-3.5 text-left transition-colors disabled:opacity-40 ${c ? "border-claro" : "border-linea"}`}
                aria-label={`${p.nombre}, ${formatoDinero(p.precioCents, p.moneda)} / ${unidadCorta(p.unidad)}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <Inicial nombre={p.nombre} className="h-10 w-10 text-base" />
                  {c ? (
                    <span className="tabular rounded-full bg-claro px-2 py-0.5 text-[0.68rem] font-semibold text-fondo">{formatoCantidad(c, p.unidad)}</span>
                  ) : agotado ? (
                    <span className="rounded-full border border-linea px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wide text-texto-3">{tx.agotado}</span>
                  ) : poco ? (
                    <span className="tabular rounded-full border border-linea px-2 py-0.5 text-[0.65rem] text-texto-3">
                      {tx.quedan} {formatoCantidad(p.stockMil!, p.unidad)}
                    </span>
                  ) : null}
                </div>
                <span className="line-clamp-2 text-sm font-semibold leading-tight text-texto">{p.nombre}</span>
                <span className="tabular mt-auto text-xs text-texto-2">
                  <b className="font-semibold text-texto">{formatoDinero(p.precioCents, p.moneda)}</b> / {unidadCorta(p.unidad)}
                </span>
              </motion.button>
            );
          })}
        </AnimatePresence>
      </div>

      <SelectorCantidad producto={elegido} onCerrar={() => setElegido(null)} />
    </section>
  );
}
