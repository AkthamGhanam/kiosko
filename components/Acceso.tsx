"use client";
import { useState } from "react";
import { motion } from "framer-motion";
import { entrar } from "@/lib/cliente/orquestador";
import { Orbe } from "./orbe/Orbe";

/**
 * Acceso al kiosko: la misma cuenta con la que la empresa entra a su panel de ANA.
 * Quien inicia sesión define todo lo demás: su asistente, su información y su catálogo.
 */
export function Acceso({ titulo = "Kiosko", detalle = "Inicia sesión con tu cuenta de ANA para preparar este kiosko con tu asistente y tu catálogo.", alEntrar }: { titulo?: string; detalle?: string; alEntrar?: () => void }) {
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [entrando, setEntrando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (entrando) return;
    setEntrando(true);
    setError(null);
    const fallo = await entrar(correo.trim(), clave);
    setEntrando(false);
    if (fallo) setError(fallo);
    else {
      setClave("");
      alEntrar?.();
    }
  }

  return (
    <div className="fondo-escena flex h-full flex-col items-center justify-center gap-2 overflow-y-auto px-6 py-10">
      <div className="h-56 w-56 shrink-0">
        <Orbe estado={entrando ? "pensando" : "reposo"} />
      </div>
      <motion.form onSubmit={enviar} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }} className="flex w-full max-w-sm flex-col gap-4 select-text">
        <div className="text-center">
          <h1 className="text-2xl font-semibold tracking-tight">{titulo}</h1>
          <p className="mt-1 text-sm text-texto-2">{detalle}</p>
        </div>
        <label className="flex flex-col gap-1.5 text-sm text-texto-2">
          Correo
          <input
            type="email"
            required
            autoComplete="username"
            inputMode="email"
            value={correo}
            onChange={(e) => setCorreo(e.target.value)}
            className="h-12 rounded-xl border border-linea bg-panel px-4 text-base text-texto outline-none transition-colors focus:border-texto-2"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm text-texto-2">
          Contraseña
          <input
            type="password"
            required
            autoComplete="current-password"
            value={clave}
            onChange={(e) => setClave(e.target.value)}
            className="h-12 rounded-xl border border-linea bg-panel px-4 text-base text-texto outline-none transition-colors focus:border-texto-2"
          />
        </label>
        <p role="alert" className={`min-h-5 text-sm text-aviso ${error ? "" : "invisible"}`}>
          {error ?? "."}
        </p>
        <motion.button whileTap={{ scale: 0.98 }} type="submit" disabled={entrando} className="h-12 rounded-xl bg-claro text-base font-semibold text-sobre transition-opacity disabled:opacity-50">
          {entrando ? "Entrando…" : "Entrar"}
        </motion.button>
      </motion.form>
    </div>
  );
}
