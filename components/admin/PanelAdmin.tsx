"use client";
// Panel de la cuenta que tiene la sesión en este kiosko: sus pedidos, lo vendido hoy y su catálogo.
// El catálogo y las existencias se administran en el panel de ANA; aquí solo se consultan.
// Pide la contraseña de la cuenta (modo gestión) y se actualiza solo con cada pedido (SSE).
import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import type { Resumen } from "@/lib/admin";
import { api } from "@/lib/cliente/api";
import { abrirGestion } from "@/lib/cliente/orquestador";
import { formatoDinero, formatoTotales } from "@/lib/dinero";
import { formatoCantidad, reglaDe, unidadCorta } from "@/lib/unidades";

type Vista = "cargando" | "sin_sesion" | "clave" | "panel";

export function PanelAdmin() {
  const [vista, setVista] = useState<Vista>("cargando");
  const [d, setD] = useState<Resumen | null>(null);
  const [conectado, setConectado] = useState(false);
  const [cambiados, setCambiados] = useState<Set<number>>(new Set());
  const previo = useRef(new Map<number, number | null>());

  const recargar = useCallback(async () => {
    const res = await api("/api/admin/resumen").catch(() => null);
    if (!res) return;
    if (res.status === 401) return setVista("sin_sesion");
    if (res.status === 403) return setVista("clave");
    if (!res.ok) return;
    const nuevo: Resumen = await res.json();
    const distintos = new Set(nuevo.productos.filter((p) => previo.current.has(p.id) && previo.current.get(p.id) !== p.stockMil).map((p) => p.id));
    previo.current = new Map(nuevo.productos.map((p) => [p.id, p.stockMil]));
    setD(nuevo);
    setVista("panel");
    if (distintos.size) {
      setCambiados(distintos);
      setTimeout(() => setCambiados(new Set()), 2200);
    }
  }, []);

  useEffect(() => {
    void recargar();
  }, [recargar]);

  useEffect(() => {
    if (vista !== "panel") return;
    const es = new EventSource("/api/admin/eventos");
    es.addEventListener("hola", () => setConectado(true));
    es.addEventListener("cambio", () => void recargar());
    es.onerror = () => setConectado(false);
    // respaldo por si el SSE se cae (proxies, varios servidores)
    const t = setInterval(() => void recargar(), 20000);
    return () => {
      es.close();
      clearInterval(t);
    };
  }, [vista, recargar]);

  if (vista === "cargando") return <main className="min-h-screen bg-fondo" />;
  if (vista === "sin_sesion")
    return (
      <Centro>
        <p className="text-sm text-texto-2">Este kiosko no tiene una sesión abierta.</p>
        <a href="/" className="mt-4 inline-flex h-11 items-center rounded-xl bg-claro px-5 text-sm font-semibold text-sobre">
          Ir al kiosko
        </a>
      </Centro>
    );
  if (vista === "clave" || !d) return <PedirClave alEntrar={recargar} />;

  const agotados = d.productos.filter((p) => p.stockMil !== null && p.stockMil < reglaDe(p.unidad).min).length;

  return (
    <main className="min-h-screen bg-fondo pb-16 text-texto select-text">
      <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-5">
        <h1 className="text-2xl font-semibold tracking-tight">Pedidos del kiosko</h1>
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-2 rounded-full border border-linea px-3 py-1.5 text-xs text-texto-2">
            <span className={`h-1.5 w-1.5 rounded-full ${conectado ? "bg-claro" : "bg-texto-3"}`} />
            {conectado ? "En vivo" : "Reconectando…"}
          </span>
          <a href="/pedidos" className="rounded-full border border-linea px-4 py-1.5 text-sm font-semibold text-texto">
            Pantalla de pedidos
          </a>
          <a href="/" className="rounded-full bg-claro px-4 py-1.5 text-sm font-semibold text-sobre">
            Ir al kiosko
          </a>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-5">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Dato titulo="Pedidos hoy" valor={String(d.hoy.pedidos)} />
          <Dato titulo="Ventas hoy" valor={formatoTotales(d.hoy.ventas)} />
          <Dato titulo="Productos" valor={String(d.productos.length)} />
          <Dato titulo="Agotados" valor={String(agotados)} />
        </div>
        <p className="mt-3 text-xs text-texto-3">
          El catálogo, los precios y las existencias se administran en el panel de ANA.
          {d.sincronizadoEn && ` Última sincronización: ${new Date(d.sincronizadoEn).toLocaleString()}.`}
          {d.sinDescontar > 0 && ` Hay ventas de ${d.sinDescontar} producto(s) pendientes de descontar en el inventario de ANA; se reintenta solo.`}
        </p>

        <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <section className="overflow-hidden rounded-2xl border border-linea bg-panel">
            <table className="w-full text-sm">
              <thead className="border-b border-linea text-left text-[0.62rem] uppercase tracking-[0.18em] text-texto-3">
                <tr>
                  <th className="px-4 py-3 font-semibold">Producto</th>
                  <th className="px-4 py-3 text-right font-semibold">Precio</th>
                  <th className="px-4 py-3 text-right font-semibold">Disponible</th>
                </tr>
              </thead>
              <tbody>
                {d.productos.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-4 py-6 text-center text-texto-3">
                      Esta cuenta todavía no tiene productos con precio en su inventario de ANA.
                    </td>
                  </tr>
                )}
                {d.productos.map((p) => (
                  <motion.tr key={p.id} animate={{ backgroundColor: cambiados.has(p.id) ? "rgba(250,250,250,0.1)" : "rgba(250,250,250,0)" }} transition={{ duration: 0.6 }} className="border-t border-linea/60">
                    <td className="px-4 py-2.5">
                      <p className="font-medium">{p.nombre}</p>
                      {p.categoria && <p className="text-xs text-texto-3">{p.categoria}</p>}
                    </td>
                    <td className="tabular whitespace-nowrap px-4 py-2.5 text-right text-texto-2">
                      {formatoDinero(p.precioCents, p.moneda)} / {unidadCorta(p.unidad)}
                    </td>
                    <td className="tabular whitespace-nowrap px-4 py-2.5 text-right font-medium">{p.stockMil === null ? <span className="text-texto-3">sin control</span> : formatoCantidad(p.stockMil, p.unidad)}</td>
                  </motion.tr>
                ))}
              </tbody>
            </table>
          </section>

          <div className="flex flex-col gap-6">
            <section className="rounded-2xl border border-linea bg-panel p-4">
              <h2 className="text-base font-semibold">Últimos pedidos</h2>
              <ul className="mt-2 divide-y divide-linea/60">
                {d.pedidos.length === 0 && <li className="py-3 text-sm text-texto-3">Aún no hay pedidos.</li>}
                {d.pedidos.map((p) => (
                  <li key={p.id} className="py-3">
                    <div className="flex items-baseline justify-between">
                      <span className="tabular font-semibold">{p.numero}</span>
                      <span className="tabular font-semibold">{formatoTotales(p.totales)}</span>
                    </div>
                    <p className="text-xs text-texto-3">
                      {new Date(p.creadoEn).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })} · {p.canal} · {p.items.map((i) => `${formatoCantidad(i.cantidad, i.unidad)} ${i.nombre}`).join(", ")}
                    </p>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-2xl border border-linea bg-panel p-4">
              <h2 className="text-base font-semibold">Lo que el asistente no entendió</h2>
              <p className="mt-1 text-xs text-texto-3">Frases de clientes que terminaron abriendo el menú. Sirven para completar nombres y descripciones en el inventario.</p>
              <ul className="mt-3 max-h-72 space-y-2 overflow-y-auto text-sm">
                {d.noEntendidas.length === 0 && <li className="text-texto-3">Nada por ahora.</li>}
                {d.noEntendidas.map((c) => (
                  <li key={c.id} className="rounded-xl border border-linea px-3 py-2">
                    <p className="font-medium">“{c.texto}”</p>
                    <p className="text-xs text-texto-3">
                      {c.motivo === "ambiguo" ? "Varias opciones" : "No entendió"} · {new Date(c.creadoEn).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}

function Centro({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen place-items-center bg-fondo px-6 text-texto">
      <div className="w-full max-w-sm text-center">{children}</div>
    </main>
  );
}

function PedirClave({ alEntrar }: { alEntrar: () => Promise<void> }) {
  const [clave, setClave] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  return (
    <Centro>
      <form
        className="flex flex-col gap-3 text-left select-text"
        onSubmit={async (e) => {
          e.preventDefault();
          if (ocupado) return;
          setOcupado(true);
          const fallo = await abrirGestion(clave);
          setClave("");
          if (fallo) setAviso(fallo);
          else await alEntrar();
          setOcupado(false);
        }}
      >
        <h1 className="text-xl font-semibold">Pedidos del kiosko</h1>
        <label className="flex flex-col gap-1.5 text-sm text-texto-2">
          Contraseña de la cuenta
          <input type="password" required autoFocus autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} className="h-12 rounded-xl border border-linea bg-panel px-4 text-base text-texto outline-none focus:border-texto-2" />
        </label>
        <p role="alert" className={`min-h-5 text-sm text-aviso ${aviso ? "" : "invisible"}`}>
          {aviso ?? "."}
        </p>
        <button type="submit" disabled={ocupado} className="h-12 rounded-xl bg-claro text-sm font-semibold text-sobre disabled:opacity-50">
          {ocupado ? "Comprobando…" : "Continuar"}
        </button>
        <a href="/" className="mt-1 text-center text-sm text-texto-2">
          Volver al kiosko
        </a>
      </form>
    </Centro>
  );
}

function Dato({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <div className="rounded-2xl border border-linea bg-panel p-4">
      <p className="text-[0.62rem] font-semibold uppercase tracking-[0.2em] text-texto-3">{titulo}</p>
      <p className="tabular mt-1 text-2xl font-semibold tracking-tight">{valor}</p>
    </div>
  );
}
