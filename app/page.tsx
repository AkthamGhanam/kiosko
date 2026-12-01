import { Kiosko } from "@/components/Kiosko";

export const dynamic = "force-dynamic";

/** El kiosko no trae nada escrito: al abrir pregunta qué cuenta tiene la sesión y se arma con sus datos. */
export default function Pagina() {
  return <Kiosko />;
}
