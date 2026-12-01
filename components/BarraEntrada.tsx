"use client";
import { useState } from "react";
import { motion } from "framer-motion";
import { enviarMensaje } from "@/lib/cliente/orquestador";

/** Caja de texto solo para pruebas (?teclado=1). En el kiosko se pide por voz o tocando. */
export function BarraEntrada() {
  const [texto, setTexto] = useState("");

  const enviar = () => {
    if (!texto.trim()) return;
    void enviarMensaje(texto, "texto");
    setTexto("");
  };

  return (
    <form
      className="flex items-center gap-3 px-5 pb-3"
      onSubmit={(e) => {
        e.preventDefault();
        enviar();
      }}
    >
      <input
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder="Escribe el pedido…"
        className="h-12 min-w-0 flex-1 rounded-full border border-linea bg-panel px-5 text-base text-texto outline-none placeholder:text-texto-3 focus:border-texto-2"
        enterKeyHint="send"
        aria-label="Escribe el pedido"
      />
      <motion.button whileTap={{ scale: 0.92 }} type="submit" disabled={!texto.trim()} aria-label="Enviar" className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-claro text-fondo disabled:opacity-30">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      </motion.button>
    </form>
  );
}
