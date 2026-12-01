// Charla y lenguaje coloquial: lo que la gente le dice al asistente que no es un pedido.
// Respuestas de una línea que siempre vuelven al pedido, con el nombre del asistente y el trato
// (tú o usted) de la cuenta. Tolera la r perdida o cambiada por l: se prueba la frase tal cual y
// con las l convertidas en r ("glacias" -> "gracias").
import { normalizar } from "./texto";
import type { Perfil } from "./ana/perfil";

type Regla = { rx: RegExp; respuestas: (p: Perfil, queDesea: string) => string[] };

const elegir = (xs: string[]) => xs[Math.floor(Math.random() * xs.length)];

/** La pregunta con la que el asistente vuelve al pedido, según el trato de la cuenta. */
export const queDesea = (p: Perfil) => (p.trato === "usted" ? "¿Qué desea llevar?" : "¿Qué te gustaría llevar?");

const REGLAS: Regla[] = [
  // insultos dirigidos al asistente: calma y de vuelta al pedido
  {
    rx: /\b(eres|tu eres|sos|que)\s+(una?\s+)?(estupid[ao]|brut[ao]|gaf[ao]|tont[ao]|idiota|inutil|mal[ao]|basura|pendej[ao]|ladilla|fastidios[ao]|lent[ao])\b|\b(estupid[ao]|brut[ao]|idiota|inutil|pendej[ao]|maldit[ao]|imbecil)\b|\bno sirves\b|\bno me entiendes\b|\bno entiendes nada\b|\b(que|esta) (vaina|cosa|maquina|broma) (tan |esta |es )?(mala|malo|fea|lenta|horrible)\b|\bno funciona\b|\bno sirve\b|\besto no sirve\b/,
    respuestas: (p) =>
      p.trato === "usted"
        ? ["Disculpe, vamos de nuevo. Dígame el producto y la cantidad, o tóquelo en el menú."]
        : ["Disculpa, vamos de nuevo. Dime el producto y la cantidad, o tócalo en el menú."],
  },
  {
    rx: /\b(como estas|como esta|como andas|como te va|que tal|que mas|todo bien|como amaneciste|como vas)\b/,
    respuestas: (_p, q) => [`Muy bien, gracias. ${q}`, `Todo bien por aquí. ${q}`],
  },
  {
    rx: /\b(quien eres|que eres|como te llamas|cual es tu nombre|eres un robot|eres una robot|eres real|eres human[ao]|eres una persona|eres de verdad|eres inteligencia)\b/,
    respuestas: (p, q) => [`Soy ${p.asistente}, ${p.rol ? p.rol.toLowerCase() : "asistente"} ${p.empresa ? `de ${p.empresa}` : "de este kiosko"}. ${q}`],
  },
  {
    rx: /\b(gracias|gacias|grasias|chevere|fino|excelente|buenisimo|genial)\b/,
    respuestas: () => ["¡Con gusto! ¿Algo más?", "¡A la orden! ¿Algo más?"],
  },
  {
    rx: /\b(chao|adios|hasta luego|nos vemos|me voy|bye|hasta pronto)\b/,
    respuestas: () => ["¡Hasta pronto!"],
  },
  {
    rx: /\b(bella|bonita|linda|hermosa|guapa|preciosa|mamacita|sexy)\b|\bte (amo|quiero)\b|\bcasate conmigo\b|\bquieres ser mi novia\b/,
    respuestas: (_p, q) => [`¡Gracias! ${q}`],
  },
  {
    rx: /\b(chiste|cuentame algo|cantame|canta|bailame|baila|juguemos|aburrido|aburrida)\b/,
    respuestas: (_p, q) => [`Eso se lo dejo a otros; yo ayudo con los pedidos. ${q}`],
  },
  {
    rx: /\b(quien gano|el juego de|beisbol|futbol|politica|presidente|clima|va a llover|que hora es|noticias)\b/,
    respuestas: (_p, q) => [`De eso no sé; yo ayudo con los pedidos. ${q}`],
  },
];

/** Respuesta para charla, cumplidos, insultos o temas fuera de la tienda. null si no aplica. */
export function responderCharla(texto: string, perfil: Perfil): string | null {
  const n = normalizar(texto);
  const conR = n.replace(/l/g, "r");
  for (const r of REGLAS) if (r.rx.test(n) || r.rx.test(conR)) return elegir(r.respuestas(perfil, queDesea(perfil)));
  return null;
}
