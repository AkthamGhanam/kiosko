"use client";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { fijar, useKiosko } from "@/lib/cliente/store";
import { cargarCuenta, comenzar, iniciarEscucha, refrescarCuenta } from "@/lib/cliente/orquestador";
import { Personaje } from "./Personaje";
import { useTema } from "@/lib/cliente/tema";
import { Acceso } from "./Acceso";
import { Carrito } from "./Carrito";
import { BarraEntrada } from "./BarraEntrada";
import { Subtitulos } from "./Subtitulos";
import { Factura } from "./Factura";
import { Controles } from "./Controles";
import { MenuProductos } from "./MenuProductos";
import { TarjetaSugerencia } from "./TarjetaSugerencia";
import { Gestion } from "./Gestion";
import { useTextos } from "@/lib/cliente/textos";

/**
 * Kiosko pensado para hablar: el personaje del asistente al centro, subtítulos y micrófono abajo.
 * No trae nada propio de ninguna empresa: se arma con los datos de la cuenta que inicia sesión y
 * con lo que esa empresa eligió para su kiosko en el panel de ANA (fondo, personaje, voz, textos).
 * No hay campo de texto (nadie escribe en un kiosko); con ?teclado=1 aparece para pruebas.
 */
export function Kiosko() {
  const pantalla = useKiosko((e) => e.pantalla);
  const idioma = useKiosko((e) => e.perfil.idioma);
  const personalizacion = useKiosko((e) => e.personalizacion);
  // fondo y colores de la cuenta; sin sesión, el diseño neutro
  useTema(pantalla === "kiosko" ? personalizacion : null);

  useEffect(() => {
    void cargarCuenta();
    // lo que la empresa cambie en ANA llega solo, sin recargar el kiosko
    const t = setInterval(() => void refrescarCuenta(), 60_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    document.documentElement.lang = idioma === "auto" ? navigator.language.slice(0, 2) : idioma;
  }, [idioma]);

  return (
    <main className="fixed inset-0 overflow-hidden bg-fondo text-texto">
      <AnimatePresence mode="wait">
        {pantalla === "cargando" && (
          <motion.div key="cargando" className="fondo-escena absolute inset-0" exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
            <div className="absolute inset-x-0 top-[12%] h-[50%] opacity-60">
              <Personaje estado="pensando" neutro />
            </div>
          </motion.div>
        )}
        {pantalla === "acceso" && (
          <motion.div key="acceso" className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>
            <Acceso />
          </motion.div>
        )}
        {pantalla === "kiosko" && (
          <motion.div key="kiosko" className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>
            <Escena />
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}

function Escena() {
  const [teclado, setTeclado] = useState(false);
  const iniciado = useKiosko((e) => e.iniciado);
  const fase = useKiosko((e) => e.fase);
  const estado = useKiosko((e) => e.estado);
  const perfil = useKiosko((e) => e.perfil);
  const conectado = useKiosko((e) => e.conectado);
  const sinInventario = useKiosko((e) => e.sinInventario);
  const parcial = useKiosko((e) => e.textoParcial);
  const mic = useKiosko((e) => e.microfonoDisponible);
  const textos = useKiosko((e) => e.personalizacion.textos);
  const tx = useTextos();

  useEffect(() => {
    setTeclado(new URLSearchParams(window.location.search).has("teclado"));
  }, []);

  // Mantener pulsado el nombre abre el modo gestión (pide la contraseña de la cuenta)
  const pulsacion = useRef<ReturnType<typeof setTimeout> | null>(null);
  const soltar = () => {
    if (pulsacion.current) clearTimeout(pulsacion.current);
    pulsacion.current = null;
  };
  const presionar = () => {
    soltar();
    pulsacion.current = setTimeout(() => fijar({ gestionAbierta: true }), 1200);
  };

  const estadoTexto = estado === "escuchando" ? (parcial ? `“${parcial}”` : tx.escuchando) : estado === "pensando" ? tx.pensando : "";

  return (
    <>
      {/* Columna: cabecera, orbe (ocupa lo que quede) y conversación. El orbe se encoge con suavidad
          cuando el pedido crece; nunca queda tapado por los subtítulos. */}
      <section className="fondo-escena absolute inset-0 flex flex-col">
        <header className="z-10 flex shrink-0 items-start justify-between gap-4 px-6 pt-5">
          <button
            type="button"
            onPointerDown={presionar}
            onPointerUp={soltar}
            onPointerLeave={soltar}
            onContextMenu={(e) => e.preventDefault()}
            className="min-h-10 min-w-24 cursor-default text-left"
            aria-label="Mantén pulsado para abrir las opciones del kiosko"
          >
            <span className="block truncate text-sm font-semibold tracking-wide text-texto-2">{perfil.empresa}</span>
          </button>
          {!conectado && <span className="rounded-full border border-linea px-3 py-1 text-[0.68rem] text-texto-3">{tx.sinDatos}</span>}
        </header>

        {/* Vertical: orbe arriba y conversación abajo. Horizontal: orbe a la izquierda y conversación a la derecha. */}
        <div className="flex min-h-0 flex-1 flex-col landscape:flex-row">
          <div className="flex min-h-0 flex-1 flex-col">
            {/* El orbe: tocarlo también sirve para hablar */}
            <button type="button" onClick={() => iniciado && mic && fase === "pedido" && iniciarEscucha()} aria-label={perfil.asistente} className="relative min-h-[20vh] w-full flex-1 cursor-default outline-none">
              <span className="absolute inset-0">
                <Personaje estado={fase === "factura" ? "reposo" : estado} />
              </span>
            </button>

            <div className="pointer-events-none flex h-12 shrink-0 flex-col items-center gap-0.5 landscape:mb-6" role="status" aria-live="polite">
              <span className="text-[0.7rem] font-semibold uppercase tracking-[0.3em] text-texto-3">{perfil.asistente}</span>
              <AnimatePresence mode="wait">
                {iniciado && estadoTexto && (
                  <motion.span key={estado} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="max-w-[80%] truncate text-sm text-texto-2">
                    {estadoTexto}
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Conversación y controles */}
          <div className="z-20 mx-auto flex w-full max-w-2xl shrink-0 flex-col landscape:w-1/2 landscape:justify-center">
            {iniciado ? (
              <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} className="flex flex-col">
                <div className="flex min-h-16 flex-col items-center justify-end gap-3 px-5 pb-4">
                  <Subtitulos />
                  <TarjetaSugerencia />
                </div>
                <Carrito ocultarVacio />
                {teclado && <BarraEntrada />}
                <Controles />
              </motion.div>
            ) : (
              <div className="h-[30vh]" />
            )}
          </div>
        </div>
      </section>

      <MenuProductos />
      <AnimatePresence>{fase === "factura" && <Factura />}</AnimatePresence>

      <AnimatePresence>
        {!iniciado && (
          <motion.button
            key="inicio"
            type="button"
            onClick={() => void comenzar()}
            className="fixed inset-0 z-30 text-center"
            exit={{ opacity: 0, transition: { duration: 0.4 } }}
            aria-label={textos.empezar || tx.empezar}
          >
            <span className="absolute inset-x-0 bottom-[12vh] flex flex-col items-center gap-3 landscape:inset-y-0 landscape:bottom-0 landscape:left-1/2 landscape:justify-center">
              {(textos.titulo || perfil.empresa) && <span className="text-balance px-8 text-3xl font-semibold tracking-tight text-texto">{textos.titulo || perfil.empresa}</span>}
              <motion.span animate={{ opacity: [0.55, 1, 0.55] }} transition={{ repeat: Infinity, duration: 2.4, ease: "easeInOut" }} className="rounded-full border border-linea bg-panel/60 px-8 py-4 text-base font-medium text-texto backdrop-blur">
                {textos.empezar || tx.empezar}
              </motion.span>
              {sinInventario && <span className="max-w-sm px-8 text-xs text-texto-3">{tx.sinProductos}</span>}
            </span>
          </motion.button>
        )}
      </AnimatePresence>

      <Gestion />
    </>
  );
}
