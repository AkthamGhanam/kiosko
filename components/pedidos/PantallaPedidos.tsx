"use client";
// Pantalla de pedidos del local (/pedidos): solo los pedidos, como las pantallas de un restaurante de
// comida rápida. A la izquierda lo que se está preparando y a la derecha lo listo para retirar.
//   · Vista del personal: cada pedido con sus productos; se toca para pasarlo a "listo" y a "entregado".
//   · Vista para clientes (?publico=1): solo los números, grandes, para una pantalla a la vista del público.
// Usa la sesión de la cuenta en este equipo (la misma del kiosko) y se actualiza sola con cada pedido.
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api } from "@/lib/cliente/api";
import { useTema } from "@/lib/cliente/tema";
import { formatoTotales } from "@/lib/dinero";
import type { Personalizacion } from "@/lib/personalizacion";
import type { EstadoPedido, PedidoTablero } from "@/lib/tablero";
import { formatoCantidad } from "@/lib/unidades";
import { Acceso } from "../Acceso";

type Datos = { empresa: string; idioma: string; personalizacion: Personalizacion; preparando: PedidoTablero[]; listos: PedidoTablero[] };
type Vista = "cargando" | "acceso" | "tablero";

const TEXTOS = {
  es: { titulo: "Pedidos", preparando: "En preparación", listos: "Listos para retirar", listo: "Listo", entregado: "Entregado", volver: "Volver a preparación", vacioPrep: "No hay pedidos en preparación.", vacioListos: "Nada por retirar todavía.", clientes: "Vista para clientes", personal: "Vista del personal", completa: "Pantalla completa", vivo: "En vivo", reconectando: "Reconectando…", deshacer: "Deshacer", paso: (n: string, a: string) => `${n} pasó a ${a}`, min: "min", ahora: "ahora", voz: "voz", tactil: "táctil", texto: "texto", fallo: "No se pudo guardar el cambio. Revisa la conexión." },
  en: { titulo: "Orders", preparando: "Preparing", listos: "Ready for pickup", listo: "Ready", entregado: "Picked up", volver: "Back to preparing", vacioPrep: "No orders being prepared.", vacioListos: "Nothing to pick up yet.", clientes: "Customer view", personal: "Staff view", completa: "Full screen", vivo: "Live", reconectando: "Reconnecting…", deshacer: "Undo", paso: (n: string, a: string) => `${n} moved to ${a}`, min: "min", ahora: "now", voz: "voice", tactil: "touch", texto: "text", fallo: "The change could not be saved. Check the connection." },
  pt: { titulo: "Pedidos", preparando: "Em preparo", listos: "Prontos para retirar", listo: "Pronto", entregado: "Entregue", volver: "Voltar ao preparo", vacioPrep: "Nenhum pedido em preparo.", vacioListos: "Nada para retirar ainda.", clientes: "Visão do cliente", personal: "Visão da equipe", completa: "Tela cheia", vivo: "Ao vivo", reconectando: "Reconectando…", deshacer: "Desfazer", paso: (n: string, a: string) => `${n} passou para ${a}`, min: "min", ahora: "agora", voz: "voz", tactil: "toque", texto: "texto", fallo: "Não foi possível salvar. Verifique a conexão." },
};
type Textos = (typeof TEXTOS)["es"];

export function PantallaPedidos() {
  const [vista, setVista] = useState<Vista>("cargando");
  const [d, setD] = useState<Datos | null>(null);
  const [vivo, setVivo] = useState(false);
  const [publico, setPublico] = useState(false);
  const [ahora, setAhora] = useState(() => Date.now());
  const [aviso, setAviso] = useState<{ texto: string; deshacer?: () => void } | null>(null);
  const [nuevos, setNuevos] = useState<Set<number>>(new Set());
  const vistos = useRef<Set<number> | null>(null);
  const enCurso = useRef(0); // cambios enviados que todavía no responden: no se pisa lo que el personal acaba de tocar

  useTema(d?.personalizacion ?? null);

  const recargar = useCallback(async () => {
    if (enCurso.current) return;
    const res = await api("/api/tablero").catch(() => null);
    if (!res) return;
    if (res.status === 401) return setVista("acceso");
    if (!res.ok || enCurso.current) return;
    const nuevo: Datos = await res.json();
    const ids = new Set([...nuevo.preparando, ...nuevo.listos].map((p) => p.id));
    if (vistos.current) {
      const recien = [...ids].filter((id) => !vistos.current!.has(id));
      if (recien.length) {
        setNuevos(new Set(recien));
        setTimeout(() => setNuevos(new Set()), 4000);
      }
    }
    vistos.current = ids;
    setD(nuevo);
    setVista("tablero");
  }, []);

  useEffect(() => {
    setPublico(new URLSearchParams(window.location.search).has("publico"));
    void recargar();
  }, [recargar]);

  useEffect(() => {
    if (vista !== "tablero") return;
    const es = new EventSource("/api/tablero/eventos");
    es.addEventListener("hola", () => setVivo(true));
    es.addEventListener("cambio", () => void recargar());
    es.onerror = () => setVivo(false);
    // respaldo por si el aviso en vivo no llega (proxies, varios servidores)
    const t = setInterval(() => void recargar(), 8000);
    const reloj = setInterval(() => setAhora(Date.now()), 20000);
    return () => {
      es.close();
      clearInterval(t);
      clearInterval(reloj);
    };
  }, [vista, recargar]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 6000);
    return () => clearTimeout(t);
  }, [aviso]);

  const idioma = d?.idioma === "auto" ? (typeof navigator !== "undefined" ? navigator.language.slice(0, 2) : "es") : (d?.idioma ?? "es");
  const tx: Textos = TEXTOS[idioma as keyof typeof TEXTOS] ?? TEXTOS.es;

  useEffect(() => {
    document.documentElement.lang = idioma;
    document.title = d?.empresa ? `${tx.titulo} · ${d.empresa}` : tx.titulo;
  }, [idioma, d?.empresa, tx.titulo]);

  /** Mueve el pedido en pantalla al instante y lo guarda; si no se pudo guardar, se vuelve a lo que diga el servidor. */
  async function mover(p: PedidoTablero, estado: EstadoPedido, conDeshacer = true) {
    const anterior = p.estado;
    setD((x) => {
      if (!x) return x;
      const todos = [...x.preparando, ...x.listos].filter((o) => o.id !== p.id);
      if (estado !== "entregado") todos.push({ ...p, estado });
      todos.sort((a, b) => a.id - b.id);
      return { ...x, preparando: todos.filter((o) => o.estado === "confirmado"), listos: todos.filter((o) => o.estado === "listo") };
    });
    enCurso.current++;
    const res = await api(`/api/tablero/${p.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ estado }) }).catch(() => null);
    enCurso.current--;
    if (!res?.ok) {
      setAviso({ texto: tx.fallo });
      return void recargar();
    }
    const nombre = estado === "listo" ? tx.listos : estado === "entregado" ? tx.entregado : tx.preparando;
    setAviso(conDeshacer ? { texto: tx.paso(p.numero, nombre.toLowerCase()), deshacer: () => void mover({ ...p, estado }, anterior, false) } : null);
  }

  function cambiarVista() {
    const q = new URLSearchParams(window.location.search);
    if (publico) q.delete("publico");
    else q.set("publico", "1");
    const resto = q.toString();
    window.history.replaceState(null, "", window.location.pathname + (resto ? `?${resto}` : ""));
    setPublico(!publico);
  }

  if (vista === "cargando") return <main className="fondo-escena fixed inset-0" />;
  if (vista === "acceso" || !d)
    return (
      <main className="fixed inset-0 bg-fondo text-texto">
        <Acceso titulo="Pantalla de pedidos" detalle="Inicia sesión con tu cuenta de ANA para ver en esta pantalla los pedidos de tu kiosko." alEntrar={() => void recargar()} />
      </main>
    );

  const transcurrido = (iso: string) => {
    const min = Math.floor((ahora - new Date(iso).getTime()) / 60000);
    return min < 1 ? tx.ahora : `${min} ${tx.min}`;
  };

  return (
    <main className="fondo-escena fixed inset-0 flex flex-col overflow-hidden text-texto select-none">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-6 pt-5 pb-3">
        <div className="min-w-0">
          <h1 className={`truncate font-semibold tracking-tight ${publico ? "text-3xl" : "text-2xl"}`}>{d.empresa || tx.titulo}</h1>
          {d.empresa && !publico && <p className="text-xs uppercase tracking-[0.25em] text-texto-3">{tx.titulo}</p>}
        </div>
        <div className="flex items-center gap-2">
          <span className="tabular text-lg font-medium text-texto-2">{new Date(ahora).toLocaleTimeString(idioma, { hour: "2-digit", minute: "2-digit" })}</span>
          {!publico && (
            <span className="flex items-center gap-2 rounded-full border border-linea px-3 py-1.5 text-xs text-texto-2">
              <span className={`h-1.5 w-1.5 rounded-full ${vivo ? "bg-claro" : "bg-texto-3"}`} />
              {vivo ? tx.vivo : tx.reconectando}
            </span>
          )}
          <button onClick={cambiarVista} className={`rounded-full border border-linea px-4 py-1.5 text-sm font-medium ${publico ? "text-texto-3 opacity-60" : "bg-panel text-texto"}`}>
            {publico ? tx.personal : tx.clientes}
          </button>
          {!publico && (
            <button onClick={() => (document.fullscreenElement ? void document.exitFullscreen() : void document.documentElement.requestFullscreen().catch(() => {}))} aria-label={tx.completa} title={tx.completa} className="grid h-9 w-9 place-items-center rounded-full border border-linea bg-panel text-texto">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
              </svg>
            </button>
          )}
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-2 gap-4 px-6 pb-6">
        <Columna titulo={tx.preparando} cuantos={d.preparando.length} vacio={tx.vacioPrep} hayPedidos={d.preparando.length > 0}>
          {publico
            ? d.preparando.map((p) => <Numero key={p.id} numero={p.numero} />)
            : d.preparando.map((p) => (
                <Tarjeta key={p.id} p={p} nuevo={nuevos.has(p.id)} tiempo={transcurrido(p.creadoEn)} tx={tx} idioma={idioma}>
                  <motion.button whileTap={{ scale: 0.97 }} onClick={() => void mover(p, "listo")} className="h-12 w-full rounded-xl bg-claro text-base font-semibold text-sobre">
                    {tx.listo}
                  </motion.button>
                </Tarjeta>
              ))}
        </Columna>
        <Columna titulo={tx.listos} cuantos={d.listos.length} vacio={tx.vacioListos} hayPedidos={d.listos.length > 0} destacada>
          {publico
            ? d.listos.map((p) => <Numero key={p.id} numero={p.numero} listo />)
            : d.listos.map((p) => (
                <Tarjeta key={p.id} p={p} nuevo={false} tiempo={transcurrido(p.creadoEn)} tx={tx} idioma={idioma} listo>
                  <div className="flex gap-2">
                    <button onClick={() => void mover(p, "confirmado")} aria-label={tx.volver} title={tx.volver} className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-linea text-texto-2">
                      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />
                      </svg>
                    </button>
                    <motion.button whileTap={{ scale: 0.97 }} onClick={() => void mover(p, "entregado")} className="h-12 flex-1 rounded-xl border border-claro text-base font-semibold text-texto">
                      {tx.entregado}
                    </motion.button>
                  </div>
                </Tarjeta>
              ))}
        </Columna>
      </div>

      <AnimatePresence>
        {aviso && !publico && (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} role="status" className="fixed inset-x-0 bottom-6 z-10 mx-auto flex w-fit max-w-[90%] items-center gap-4 rounded-full border border-linea bg-panel-2 py-2.5 pr-3 pl-5 text-sm shadow-2xl">
            <span>{aviso.texto}</span>
            {aviso.deshacer && (
              <button
                onClick={() => {
                  aviso.deshacer?.();
                  setAviso(null);
                }}
                className="rounded-full bg-claro px-4 py-1.5 font-semibold text-sobre"
              >
                {tx.deshacer}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}

function Columna({ titulo, cuantos, vacio, hayPedidos, destacada = false, children }: { titulo: string; cuantos: number; vacio: string; hayPedidos: boolean; destacada?: boolean; children: React.ReactNode }) {
  return (
    <section className={`flex min-h-0 flex-col rounded-3xl border ${destacada ? "border-claro/50" : "border-linea"} bg-panel/75 backdrop-blur`}>
      <h2 className="flex shrink-0 items-center justify-between gap-3 border-b border-linea px-5 py-4">
        <span className="text-sm font-semibold uppercase tracking-[0.22em] text-texto-2">{titulo}</span>
        <span className={`tabular grid h-8 min-w-8 place-items-center rounded-full px-2 text-sm font-semibold ${destacada && cuantos ? "bg-claro text-sobre" : "bg-panel-2 text-texto-2"}`}>{cuantos}</span>
      </h2>
      <div className="sin-scroll min-h-0 flex-1 overflow-y-auto p-4">
        {hayPedidos ? <div className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] content-start gap-3">{children}</div> : <p className="grid h-full place-items-center px-6 text-center text-sm text-texto-3">{vacio}</p>}
      </div>
    </section>
  );
}

function Tarjeta({ p, nuevo, tiempo, tx, idioma, listo = false, children }: { p: PedidoTablero; nuevo: boolean; tiempo: string; tx: Textos; idioma: string; listo?: boolean; children: React.ReactNode }) {
  const canal = p.canal === "voz" ? tx.voz : p.canal === "texto" ? tx.texto : tx.tactil;
  return (
    <motion.article layout initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.25 }} className={`flex flex-col gap-3 rounded-2xl border bg-panel p-4 ${nuevo || listo ? "border-claro" : "border-linea"}`} aria-label={p.numero}>
      <header className="flex items-start justify-between gap-2">
        <span className="tabular text-3xl font-semibold tracking-tight">{p.numero}</span>
        <span className="text-right text-xs leading-tight text-texto-3">
          <span className="tabular block text-sm font-medium text-texto-2">{tiempo}</span>
          {new Date(p.creadoEn).toLocaleTimeString(idioma, { hour: "2-digit", minute: "2-digit" })} · {canal}
        </span>
      </header>
      <ul className="flex flex-1 flex-col gap-1 text-sm">
        {p.items.map((i, k) => (
          <li key={k} className="flex gap-2">
            <span className="tabular shrink-0 font-semibold">{formatoCantidad(i.cantidad, i.unidad)}</span>
            <span className="text-texto-2">{i.nombre}</span>
          </li>
        ))}
      </ul>
      <p className="tabular text-right text-xs text-texto-3">{formatoTotales(p.totales)}</p>
      {children}
    </motion.article>
  );
}

function Numero({ numero, listo = false }: { numero: string; listo?: boolean }) {
  return (
    <motion.div layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className={`tabular grid h-24 place-items-center rounded-2xl text-4xl font-semibold tracking-tight ${listo ? "bg-claro text-sobre" : "border border-linea bg-panel text-texto-2"}`}>
      {numero}
    </motion.div>
  );
}
