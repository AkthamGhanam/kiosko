"use client";
import { motion } from "framer-motion";
import { useKiosko } from "@/lib/cliente/store";
import { abrirMenu, iniciarEscucha } from "@/lib/cliente/orquestador";
import { useTextos } from "@/lib/cliente/textos";

/** Botón de micrófono. Mientras escucha, un anillo late alrededor. */
export function BotonMicrofono({ pequeno = false }: { pequeno?: boolean }) {
  const estado = useKiosko((e) => e.estado);
  const mic = useKiosko((e) => e.microfonoDisponible);
  const tx = useTextos();
  if (!mic) return null;
  const escuchando = estado === "escuchando";
  const tam = pequeno ? "h-12 w-12" : "h-20 w-20";
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.92 }}
      onClick={iniciarEscucha}
      aria-label={escuchando ? tx.dejarDeEscuchar : tx.hablar}
      aria-pressed={escuchando}
      className={`relative grid ${tam} shrink-0 place-items-center rounded-full transition-colors duration-300 ${escuchando ? "bg-claro text-fondo" : "border border-linea bg-panel text-texto"}`}
    >
      {escuchando && <motion.span className="absolute inset-0 rounded-full border border-claro" animate={{ scale: [1, 1.55], opacity: [0.5, 0] }} transition={{ duration: 1.4, repeat: Infinity, ease: "easeOut" }} />}
      <svg viewBox="0 0 24 24" className={`relative ${pequeno ? "h-5 w-5" : "h-8 w-8"}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" stroke="none" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
      </svg>
    </motion.button>
  );
}

/** Barra inferior del kiosko: menú a un lado, micrófono al centro. Sin teclado. */
export function Controles() {
  const mic = useKiosko((e) => e.microfonoDisponible);
  const estado = useKiosko((e) => e.estado);
  const tx = useTextos();
  const pista = estado === "escuchando" ? tx.escuchandoPista : estado === "pensando" ? tx.momentoPista : tx.hablar;
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 px-5 pb-6">
      <motion.button
        whileTap={{ scale: 0.96 }}
        onClick={() => abrirMenu()}
        className={`flex items-center gap-2 justify-self-start rounded-full border border-linea bg-panel px-5 py-3.5 text-sm font-semibold text-texto ${mic ? "" : "col-span-3 justify-self-center px-10 text-base"}`}
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
          <rect x="3" y="3" width="7.5" height="7.5" rx="2" />
          <rect x="13.5" y="3" width="7.5" height="7.5" rx="2" />
          <rect x="3" y="13.5" width="7.5" height="7.5" rx="2" />
          <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" />
        </svg>
        {tx.verMenu}
      </motion.button>
      {mic && (
        <div className="flex flex-col items-center gap-2">
          <BotonMicrofono />
          <span className="text-xs text-texto-3">{pista}</span>
        </div>
      )}
      {mic && <span />}
    </div>
  );
}
