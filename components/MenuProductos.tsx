"use client";
import { AnimatePresence, motion } from "framer-motion";
import { useKiosko } from "@/lib/cliente/store";
import { cerrarMenu } from "@/lib/cliente/orquestador";
import { useTextos } from "@/lib/cliente/textos";
import { Catalogo } from "./Catalogo";
import { Carrito } from "./Carrito";
import { BotonMicrofono } from "./Controles";

/** Menú táctil: sube desde abajo (vertical) o entra por la derecha (horizontal).
 * Lo abre el cliente con "Ver menú" o el asistente cuando no entiende. */
export function MenuProductos() {
  const abierto = useKiosko((e) => e.menuAbierto);
  const tx = useTextos();
  return (
    <AnimatePresence>
      {abierto && (
        <>
          <motion.div key="velo" className="fixed inset-0 z-30 bg-black/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={cerrarMenu} />
          <motion.section
            key="menu"
            role="dialog"
            aria-label={tx.menu}
            className="fixed inset-x-0 bottom-0 z-40 flex h-[72%] flex-col rounded-t-3xl border-t border-linea bg-fondo-2 landscape:inset-y-0 landscape:left-auto landscape:right-0 landscape:h-full landscape:w-[52%] landscape:rounded-l-3xl landscape:rounded-tr-none landscape:border-l landscape:border-t-0"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 300, damping: 36 }}
          >
            <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-linea landscape:hidden" />
            <div className="flex items-center gap-3 px-5 pb-3 pt-4">
              <div className="min-w-0 flex-1">
                <h2 className="text-xl font-semibold">{tx.menu}</h2>
                <p className="text-xs text-texto-3">{tx.tocaProducto}</p>
              </div>
              <BotonMicrofono pequeno />
              <motion.button whileTap={{ scale: 0.92 }} onClick={cerrarMenu} aria-label={tx.cerrar} className="grid h-12 w-12 place-items-center rounded-full border border-linea bg-panel text-texto">
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </motion.button>
            </div>
            <Catalogo />
            <Carrito />
          </motion.section>
        </>
      )}
    </AnimatePresence>
  );
}
