// Ficha de la empresa y de su asistente, tal como la guarda ANA-AI (endpoints /empresa), pasada
// a una forma cómoda para el kiosko. De aquí sale TODO lo que personaliza la experiencia:
// cómo se llama el asistente, cómo habla, en qué idioma, cómo saluda y qué sabe de la empresa.
// Si la cuenta todavía no llenó su ficha, el kiosko funciona con valores neutros.

export type Idioma = "es" | "en" | "pt" | "auto";

export type Perfil = {
  /** Nombre que la empresa le puso a su asistente en el panel. */
  asistente: string;
  /** Nombre visible de la empresa ("" si aún no hay ficha). */
  empresa: string;
  pais: string;
  rol: string;
  tono: string;
  idioma: Idioma;
  trato: "tu" | "usted";
  /** Saludo que la empresa pidió usar ("" = el del kiosko). */
  saludo: string;
  /** Indicaciones de estilo y restricciones escritas por la empresa. */
  indicaciones: string;
  descripcion: string;
  hace: string;
  mision: string;
  valores: string;
  vision: string;
  /** Redes y teléfono: { instagram: "@...", whatsapp: "..." } */
  canales: Record<string, string>;
  /** Solo del kiosko (Empresa → Kiosko en el panel): lo que dice al cerrar el pedido, después del total. */
  despedida: string;
  /** Solo del kiosko: "breve" = una frase corta por respuesta; "normal" = hasta dos. */
  largo: "breve" | "normal";
};

export const PERFIL_NEUTRO: Perfil = {
  asistente: "ANA",
  empresa: "",
  pais: "",
  rol: "",
  tono: "",
  idioma: "es",
  trato: "tu",
  saludo: "",
  indicaciones: "",
  descripcion: "",
  hace: "",
  mision: "",
  valores: "",
  vision: "",
  canales: {},
  despedida: "",
  largo: "breve",
};

/** Los campos llegan como "['Profesional']", "None" o texto: se dejan en texto plano. */
function limpio(valor: unknown): string {
  if (valor === null || valor === undefined) return "";
  const t = String(valor).trim();
  if (!t || ["None", "null", "undefined", "[]"].includes(t)) return "";
  return t.replace(/^\[['"]?|['"]?\]$/g, "").trim();
}

function idiomaDe(texto: string): Idioma {
  const t = texto.toLowerCase();
  if (/ingl|english/.test(t)) return "en";
  if (/portug/.test(t)) return "pt";
  if (/mismo idioma|del usuario|del cliente|auto/.test(t)) return "auto";
  return "es";
}

/** Convierte la respuesta de GET /empresa/search/<cuenta> en un Perfil. */
export function perfilDesdeFicha(ficha: unknown): Perfil {
  if (!ficha || typeof ficha !== "object") return { ...PERFIL_NEUTRO };
  const d = ficha as Record<string, unknown>;
  const info = (d.companyInfo ?? {}) as Record<string, unknown>;
  const redes = (d.socials ?? {}) as Record<string, unknown>;

  // El panel manda el estilo como frases dentro de "restrictions" (unidas con ". "): se separan las que
  // el kiosko entiende, igual que hace el panel al leer la ficha.
  let trato: Perfil["trato"] = "tu";
  let saludo = "";
  let enSaludo = false;
  const otras: string[] = [];
  for (const frase of limpio(d.restrictions).split(/\.\s+/).map((f) => f.trim().replace(/\.$/, "")).filter(Boolean)) {
    const m = /^para saludar usa:\s*(.+)$/i.exec(frase);
    // un saludo de dos frases ("Hola, soy Luna. ¿Qué se te antoja?") llega partido: la pregunta sigue siendo saludo
    const sigueElSaludo: boolean = enSaludo && (/^[¿¡]/.test(frase) || /[?!]$/.test(frase));
    enSaludo = Boolean(m) || sigueElSaludo;
    if (/^trata al cliente de usted$/i.test(frase)) trato = "usted";
    else if (/^tutea al cliente$/i.test(frase)) trato = "tu";
    else if (m) saludo = m[1].trim();
    else if (sigueElSaludo) saludo = `${saludo}. ${frase}`;
    else otras.push(frase);
  }

  const canales: Record<string, string> = {};
  for (const [red, valor] of Object.entries(redes)) if (limpio(valor)) canales[red] = limpio(valor);

  return {
    asistente: limpio(d.name) || PERFIL_NEUTRO.asistente,
    empresa: limpio(d.company),
    pais: limpio(d.country),
    rol: limpio(d.role),
    tono: limpio(d.tone),
    idioma: idiomaDe(limpio(d.lang)),
    trato,
    saludo,
    indicaciones: otras.join(". "),
    descripcion: limpio(info.biz),
    hace: limpio(info.does),
    mision: limpio(info.mission),
    valores: limpio(info.values),
    vision: limpio(info.vision),
    canales,
    despedida: "",
    largo: "breve",
  };
}

/** Lee el perfil guardado en la base (JSON) completando lo que falte. */
export function perfilGuardado(json: string | null | undefined): Perfil {
  try {
    const v = json ? JSON.parse(json) : null;
    return v && typeof v === "object" ? { ...PERFIL_NEUTRO, ...v, canales: { ...(v.canales ?? {}) } } : { ...PERFIL_NEUTRO };
  } catch {
    return { ...PERFIL_NEUTRO };
  }
}

/** Lo que el asistente sabe de la empresa, en un párrafo para el modelo. */
export function parrafoEmpresa(p: Perfil): string {
  const partes: string[] = [];
  const punto = (s: string) => s.replace(/[.\s]+$/, "") + ".";
  if (p.empresa) partes.push(`Empresa: ${punto(p.empresa)}`);
  if (p.pais) partes.push(`País: ${punto(p.pais)}`);
  if (p.descripcion) partes.push(punto(p.descripcion));
  if (p.hace) partes.push(`Qué ofrece: ${punto(p.hace)}`);
  if (p.mision) partes.push(`Misión: ${punto(p.mision)}`);
  if (p.vision) partes.push(`Visión: ${punto(p.vision)}`);
  if (p.valores) partes.push(`Valores: ${punto(p.valores)}`);
  const canales = Object.entries(p.canales).map(([red, v]) => `${red}: ${v}`).join(", ");
  partes.push(canales ? `Canales de contacto: ${canales}.` : "Canales de contacto: no hay redes ni teléfono registrados; no inventes ninguno.");
  return partes.join(" ");
}

/** Código de idioma para la voz (reconocer y hablar). "auto" deja que el motor lo detecte. */
export const idiomaVoz = (p: Perfil): string | undefined => (p.idioma === "auto" ? undefined : p.idioma);

/** Frases fijas del kiosko en el idioma y el trato de la cuenta. */
export function frases(p: Perfil) {
  const usted = p.trato === "usted";
  // la despedida propia del kiosko se dice después del total
  const cierre = (frase: string) => (p.despedida ? `${frase} ${p.despedida}` : frase);
  if (p.idioma === "en") {
    return {
      saludo: p.saludo || `Hi, I'm ${p.asistente}. What can I get you?`,
      otraVez: "Hi! What can I get you?",
      algoMas: "Anything else?",
      confirmar: "Done. Shall I confirm it?",
      total: (t: string) => cierre(`All set, the total is ${t}. Your receipt is on screen.`),
      sinConexion: "I lost the connection. Could you say that again?",
      noEscuche: "I didn't catch that. Could you repeat it?",
      sinMicrofono: "I can't use the microphone. Tap the products on the menu.",
      agregados: "Done, added. Shall I confirm it?",
      queMas: "Sure. What else?",
      noRegistro: "Sorry, I couldn't register the order. Please try again.",
      fuera: (n: string) => `There wasn't enough stock of ${n}, so I left it out.`,
      noAlcanza: (n: string) => `There isn't enough stock of ${n}. Adjust the quantities and try again.`,
    };
  }
  if (p.idioma === "pt") {
    return {
      saludo: p.saludo || `Olá, sou ${p.asistente}. O que vai querer?`,
      otraVez: "Olá! O que vai querer?",
      algoMas: "Mais alguma coisa?",
      confirmar: "Pronto. Confirmo o pedido?",
      total: (t: string) => cierre(`Pronto, o total é ${t}. O comprovante está na tela.`),
      sinConexion: "Perdi a conexão. Pode repetir?",
      noEscuche: "Não ouvi. Pode repetir?",
      sinMicrofono: "Não tenho acesso ao microfone. Toque nos produtos do menu.",
      agregados: "Pronto, adicionados. Confirmo o pedido?",
      queMas: "Certo. O que mais?",
      noRegistro: "Desculpe, não consegui registrar o pedido. Tente de novo.",
      fuera: (n: string) => `Não havia estoque suficiente de ${n}, então ficou de fora.`,
      noAlcanza: (n: string) => `Não há estoque suficiente de ${n}. Ajuste as quantidades e tente de novo.`,
    };
  }
  return {
    saludo: p.saludo || (usted ? `Hola, soy ${p.asistente}. ¿Qué desea llevar?` : `Hola, soy ${p.asistente}. ¿Qué te gustaría llevar?`),
    otraVez: usted ? "¡Hola! ¿Qué desea llevar?" : "¡Hola! ¿Qué te gustaría llevar?",
    algoMas: "¿Algo más?",
    confirmar: usted ? "Listo. ¿Se lo confirmo?" : "Listo. ¿Te lo confirmo?",
    total: (t: string) => cierre(`Listo, el total es ${t}. El comprobante sale en pantalla.`),
    sinConexion: usted ? "Perdí la conexión. ¿Me lo repite?" : "Perdí la conexión. ¿Me lo repites?",
    noEscuche: usted ? "No le escuché. ¿Me lo repite?" : "No te escuché. ¿Me lo repites?",
    sinMicrofono: usted ? "No tengo acceso al micrófono. Toque los productos en el menú." : "No tengo acceso al micrófono. Toca los productos en el menú.",
    agregados: usted ? "Listo, agregados. ¿Se lo confirmo?" : "Listo, agregados. ¿Te lo confirmo?",
    queMas: usted ? "De acuerdo. ¿Qué más desea?" : "De acuerdo. ¿Qué más quieres?",
    noRegistro: usted ? "Disculpe, no pude registrar el pedido. Intente de nuevo." : "Disculpa, no pude registrar el pedido. Intenta de nuevo.",
    fuera: (n: string) => `No alcanzaron las existencias de ${n}, así que quedó fuera.`,
    noAlcanza: (n: string) => (usted ? `No alcanzan las existencias de ${n}. Ajuste las cantidades e intente otra vez.` : `No alcanzan las existencias de ${n}. Ajusta las cantidades e intenta otra vez.`),
  };
}

export type Frases = ReturnType<typeof frases>;
