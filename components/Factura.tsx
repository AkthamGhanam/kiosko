"use client";
import { motion } from "framer-motion";
import { useKiosko } from "@/lib/cliente/store";
import { nuevoPedido } from "@/lib/cliente/orquestador";
import { useRegion, useTextos } from "@/lib/cliente/textos";
import { formatoDinero, formatoTotales } from "@/lib/dinero";
import { formatoCantidad, unidadCorta } from "@/lib/unidades";

/** Comprobante del pedido: sin marca de nadie más que el nombre de la empresa de la cuenta. */
export function Factura() {
  const f = useKiosko((e) => e.factura);
  const empresa = useKiosko((e) => e.perfil.empresa);
  // cómo se paga: lo que la empresa escribió para su kiosko; si no, pagar en caja con el número de orden
  const pago = useKiosko((e) => e.personalizacion.textos.pago);
  const tx = useTextos();
  const region = useRegion();
  if (!f) return null;
  const fecha = new Date(f.fecha);
  const muchas = f.lineas.length > 6;
  const pad = muchas ? "py-1.5" : "py-2.5";
  const cont = { hidden: {}, show: { transition: { staggerChildren: muchas ? 0.02 : 0.04, delayChildren: 0.2 } } };
  const fila = { hidden: { opacity: 0, y: 6 }, show: { opacity: 1, y: 0 } };

  return (
    <motion.div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.article
        initial={{ y: 40, opacity: 0, scale: 0.98 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={{ y: -20, opacity: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-linea bg-panel"
        aria-label={`${tx.orden} ${f.numero}`}
      >
        <div className="flex shrink-0 items-end justify-between gap-4 border-b border-linea px-6 py-5">
          <div className="min-w-0 leading-tight">
            {empresa && <p className="truncate text-lg font-semibold">{empresa}</p>}
            <p className="text-xs text-texto-3">{tx.comprobante}</p>
          </div>
          <div className="text-right">
            <p className="text-[0.62rem] uppercase tracking-[0.25em] text-texto-3">{tx.orden}</p>
            <p className="tabular text-3xl font-semibold tracking-tight">{f.numero}</p>
          </div>
        </div>

        {/* Solo la lista de productos hace scroll: cabecera, total y botón siempre a la vista */}
        <div className="flex min-h-0 flex-1 flex-col px-6 pt-4">
          <p className="tabular shrink-0 text-xs text-texto-3">
            {fecha.toLocaleDateString(region, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · {fecha.toLocaleTimeString(region, { hour: "2-digit", minute: "2-digit" })}
          </p>

          <div className="sin-scroll relative mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain" data-testid="factura-lineas">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-panel">
                <tr className="border-b border-linea text-left text-[0.62rem] uppercase tracking-[0.18em] text-texto-3">
                  <th className="pb-2 font-semibold">{tx.producto}</th>
                  <th className="pb-2 text-right font-semibold">{tx.cantidad}</th>
                  <th className="pb-2 text-right font-semibold">{tx.precio}</th>
                  <th className="pb-2 text-right font-semibold">{tx.subtotal}</th>
                </tr>
              </thead>
              <motion.tbody variants={cont} initial="hidden" animate="show">
                {f.lineas.map((l, i) => (
                  <motion.tr key={i} variants={fila} className="border-b border-linea/60">
                    <td className={`${pad} pr-2 font-medium`}>{l.nombre}</td>
                    <td className={`tabular ${pad} whitespace-nowrap text-right`}>{formatoCantidad(l.cantidad, l.unidad)}</td>
                    <td className={`tabular ${pad} whitespace-nowrap text-right text-texto-3`}>
                      {formatoDinero(l.precioCents, l.moneda)}/{unidadCorta(l.unidad)}
                    </td>
                    <td className={`tabular ${pad} whitespace-nowrap text-right font-medium`}>{formatoDinero(l.subtotalCents, l.moneda)}</td>
                  </motion.tr>
                ))}
              </motion.tbody>
            </table>
          </div>
          {muchas && (
            <p className="shrink-0 pt-1 text-center text-[0.7rem] text-texto-3">
              {f.lineas.length} {tx.productos} · {tx.desliza}
            </p>
          )}
        </div>

        <div className="shrink-0 px-6 pb-6">
          <div className="mt-3 flex items-end justify-between border-t border-linea pt-4">
            <span className="text-xs font-semibold uppercase tracking-[0.25em] text-texto-3">{tx.total}</span>
            <span className="tabular text-3xl font-semibold tracking-tight">{formatoTotales(f.totales)}</span>
          </div>
          <p className="mt-3 max-h-28 overflow-y-auto whitespace-pre-line text-sm text-texto-2">{pago || tx.pagarEnCaja}</p>
          <motion.button whileTap={{ scale: 0.98 }} onClick={() => void nuevoPedido()} className="mt-5 h-14 w-full rounded-2xl bg-claro text-base font-semibold text-sobre">
            {tx.nuevoPedido}
          </motion.button>
        </div>
      </motion.article>
    </motion.div>
  );
}
