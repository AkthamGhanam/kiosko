"use client";
import { AnimatePresence, motion } from "framer-motion";
import { useKiosko } from "@/lib/cliente/store";

/** Subtítulos: lo último que dijo el cliente (tenue) y lo último que dijo el asistente. */
export function Subtitulos() {
  const mensajes = useKiosko((e) => e.mensajes);
  const ultimos = mensajes.slice(-2);
  return (
    <div className="pointer-events-none flex w-full flex-col items-center gap-1.5 text-center">
      <AnimatePresence initial={false} mode="popLayout">
        {ultimos.map((m) => (
          <motion.p
            key={m.id}
            layout
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6, transition: { duration: 0.15 } }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className={m.rol === "asistente" ? "max-w-[92%] text-balance text-lg font-medium leading-snug text-texto" : "max-w-[85%] text-balance text-sm leading-snug text-texto-3"}
          >
            {m.texto}
          </motion.p>
        ))}
      </AnimatePresence>
    </div>
  );
}
