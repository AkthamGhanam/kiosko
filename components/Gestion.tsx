"use client";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { fijar, useKiosko } from "@/lib/cliente/store";
import { abrirGestion, cargarCuenta, salir } from "@/lib/cliente/orquestador";

/**
 * Opciones del kiosko para quien lo administra. Se abre manteniendo pulsado el nombre de la empresa
 * y pide la contraseña de la cuenta: un cliente no puede cerrar la sesión ni ver los pedidos.
 */
export function Gestion() {
  const abierta = useKiosko((e) => e.gestionAbierta);
  const correo = useKiosko((e) => e.correo);
  const empresa = useKiosko((e) => e.perfil.empresa);
  const [clave, setClave] = useState("");
  const [dentro, setDentro] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (!abierta) {
      setClave("");
      setDentro(false);
      setAviso(null);
    }
  }, [abierta]);

  const cerrar = () => fijar({ gestionAbierta: false });

  async function comprobar(e: React.FormEvent) {
    e.preventDefault();
    if (ocupado) return;
    setOcupado(true);
    const fallo = await abrirGestion(clave);
    setOcupado(false);
    setClave("");
    if (fallo) setAviso(fallo);
    else {
      setAviso(null);
      setDentro(true);
    }
  }

  async function actualizar() {
    setOcupado(true);
    const ok = await cargarCuenta(true);
    setOcupado(false);
    setAviso(ok ? "Datos actualizados." : "No se pudieron actualizar los datos.");
  }

  async function cerrarSesion() {
    setOcupado(true);
    const fallo = await salir();
    setOcupado(false);
    if (fallo) setAviso(fallo);
  }

  const boton = "h-12 rounded-xl border border-linea bg-panel-2 px-4 text-left text-sm font-medium text-texto transition-opacity disabled:opacity-50";

  return (
    <AnimatePresence>
      {abierta && (
        <motion.div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-5 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={cerrar}>
          <motion.div
            role="dialog"
            aria-label="Opciones del kiosko"
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-linea bg-panel p-6 select-text"
          >
            <h2 className="text-lg font-semibold">Opciones del kiosko</h2>
            <p className="mt-1 truncate text-sm text-texto-2">{empresa ? `${empresa} · ${correo}` : correo}</p>

            {!dentro ? (
              <form onSubmit={comprobar} className="mt-5 flex flex-col gap-3">
                <label className="flex flex-col gap-1.5 text-sm text-texto-2">
                  Contraseña de la cuenta
                  <input
                    type="password"
                    required
                    autoFocus
                    autoComplete="current-password"
                    value={clave}
                    onChange={(e) => setClave(e.target.value)}
                    className="h-12 rounded-xl border border-linea bg-fondo-2 px-4 text-base text-texto outline-none focus:border-texto-2"
                  />
                </label>
                <button type="submit" disabled={ocupado} className="h-12 rounded-xl bg-claro text-sm font-semibold text-sobre disabled:opacity-50">
                  {ocupado ? "Comprobando…" : "Continuar"}
                </button>
              </form>
            ) : (
              <div className="mt-5 flex flex-col gap-2">
                <button className={boton} disabled={ocupado} onClick={() => void actualizar()}>
                  Actualizar datos desde ANA
                </button>
                <a className={`${boton} flex items-center`} href="/pedidos">
                  Pantalla de pedidos del local
                </a>
                <a className={`${boton} flex items-center`} href="/admin">
                  Ventas, catálogo y frases no entendidas
                </a>
                <button className={boton} disabled={ocupado} onClick={() => void cerrarSesion()}>
                  Cerrar sesión en este kiosko
                </button>
              </div>
            )}
            <p role="status" className={`mt-3 min-h-5 text-sm text-texto-2 ${aviso ? "" : "invisible"}`}>
              {aviso ?? "."}
            </p>
            <button onClick={cerrar} className="mt-1 h-11 w-full rounded-xl text-sm text-texto-2">
              Volver al kiosko
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
