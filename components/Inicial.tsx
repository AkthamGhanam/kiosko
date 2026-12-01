/** Ficha neutra de un producto: su inicial. El kiosko no lleva ilustraciones de ningún catálogo. */
export function Inicial({ nombre, className = "h-12 w-12 text-lg" }: { nombre: string; className?: string }) {
  const letra = [...nombre.trim()][0]?.toUpperCase() ?? "·";
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-2xl border border-linea bg-panel-2 font-semibold text-texto-2 ${className}`}>
      {letra}
    </span>
  );
}
