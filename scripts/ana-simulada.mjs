// ANA simulada: un servidor local que hace de Firebase Authentication y de ANA-AI para probar el
// kiosko sin cuentas reales ni el servidor de ANA (npm run demo). También lo usan las pruebas.
//
// Imita solo lo que el kiosko usa, con las mismas rutas y formatos que los servicios reales:
//   Firebase   POST /firebase/login    (accounts:signInWithPassword)   correo y contraseña -> tokens
//              POST /firebase/token    (securetoken)                    renovar el token
//              GET  /firebase/llaves   (JWK de securetoken)             llaves públicas para verificar
//   ANA-AI     GET  /empresa/search/<cuenta>      ficha de la empresa y del asistente
//              GET  /inventario/search/<cuenta>   inventario
//              PUT  /inventario/update/<cuenta>   reemplaza el inventario
// Igual que ANA-AI, la cuenta sale del token (cuenta_<uid>) y pedir la de otro responde 403.
// Los datos viven en memoria: al reiniciar vuelven a los de ejemplo.
import { createServer } from "node:http";
import { createSign, createVerify, generateKeyPairSync, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

const b64 = (x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");

/** Cuentas de ejemplo: tres empresas distintas y una cuenta recién creada, sin datos. */
export function cuentasDeEjemplo() {
  const producto = (id, item, category, price, stock, unit, description = "", coin = "USD") => ({ id, item, category, price, coin, stock, unit, section: "", description });
  return {
    "cafe@demo.test": {
      uid: "cafe01",
      clave: "demo1234",
      ficha: {
        name: "Luna",
        company: "Café Aurora",
        country: "Colombia",
        color: "",
        tone: "Cercano",
        voice: "",
        lang: "español",
        tags: "",
        restrictions: "Tutea al cliente. Responde de forma breve. No uses emojis. Para saludar usa: ¡Hola! Soy Luna, de Café Aurora. ¿Qué se te antoja hoy?",
        role: "Barista virtual",
        companyInfo: { biz: "Cafetería de especialidad. Horario de atención: lunes a sábado de 7 a. m. a 7 p. m.. Ubicación: Calle 10 # 4-21", does: "Café de origen, bebidas frías y repostería del día", mission: "", values: "", vision: "" },
        socials: { instagram: "@cafeaurora", facebook: "", linkedin: "", whatsapp: "" },
        Last_update: "01-12-2026",
      },
      inventario: [
        producto(1, "Espresso", "Café", 2.2, "", "unidad", "Café concentrado, intenso"),
        producto(2, "Capuchino", "Café", 3.5, "", "unidad", "Espresso con leche vaporizada y espuma"),
        producto(3, "Latte frío", "Café", 3.9, "", "unidad", "Espresso con leche fría y hielo"),
        producto(4, "Té chai", "Bebidas", 3.2, "", "unidad", "Té negro especiado con leche"),
        producto(5, "Limonada de coco", "Bebidas", 3.6, 14, "unidad", "Fría, cremosa y refrescante"),
        producto(6, "Croissant de mantequilla", "Repostería", 2.4, 9, "unidad", "Horneado en la mañana"),
        producto(7, "Brownie de chocolate", "Repostería", 2.8, 6, "unidad", "Chocolate oscuro con nueces, algo dulce para acompañar el café"),
        producto(8, "Galleta de avena", "Repostería", 1.5, 0, "unidad", "Con pasas"),
        producto(9, "Café en grano de la casa", "Para llevar", 18, 12.5, "kg", "Tueste medio, notas de panela y cacao"),
      ],
    },
    "especias@demo.test": {
      uid: "esp02",
      clave: "demo1234",
      ficha: {
        name: "Sol",
        company: "Especias del Valle",
        country: "Venezuela",
        color: "",
        tone: "Profesional",
        voice: "",
        lang: "español",
        tags: "",
        restrictions: "Trata al cliente de usted. Responde de forma breve. No uses emojis",
        role: "",
        companyInfo: { biz: "Tienda de condimentos, maní y frutos secos al peso", does: "Especias, granos y frutos secos vendidos por gramos", mission: "", values: "", vision: "" },
        socials: { instagram: "", facebook: "", linkedin: "", whatsapp: "0412-0000000" },
        Last_update: "01-12-2026",
      },
      inventario: [
        producto(1, "Avena en hojuelas", "Granos y cereales", 3.2, 8, "kg", "Para desayunos, batidos y granola"),
        producto(2, "Maní Dandy", "Maní y frutos secos", 9.5, 5, "kg", "Maní cubierto crujiente, para picar"),
        producto(3, "Paprika", "Especias", 14, 2.5, "kg", "Color y sabor ahumado para pollo y carnes"),
        producto(4, "Maní salado", "Maní y frutos secos", 7.8, 6, "kg", "Para picar"),
        producto(5, "Maní tostado", "Maní y frutos secos", 7.2, 6, "kg", "Sin sal"),
        producto(6, "Comino molido", "Especias", 12.5, 2, "kg", "Para guisos y carnes"),
        producto(7, "Orégano", "Especias", 15, 1.5, "kg", "Para salsas, pasta y pizza"),
        producto(8, "Pimienta negra", "Especias", 22, 1.8, "kg", "Molida"),
        producto(9, "Canela molida", "Especias", 18, 1.5, "kg", "Para postres, algo dulce y café"),
        producto(10, "Nuez moscada", "Especias", 35, 0.6, "kg", "Para salsas y postres"),
        producto(11, "Merey", "Maní y frutos secos", 24, 2.5, "kg", "Anacardo tostado"),
        producto(12, "Almendras", "Maní y frutos secos", 21, 2.5, "kg", ""),
        producto(13, "Pasas", "Dulces y frutas secas", 9, 3, "kg", "Uvas pasas, algo dulce"),
        producto(14, "Ajo en polvo", "Especias", 13, 2, "kg", "Para adobar carnes y pollo"),
        producto(15, "Clavo de olor", "Especias", 30, 0.5, "kg", "Para dulces y bebidas calientes"),
        producto(16, "Curry", "Especias", 16, 1.2, "kg", "Para pollo y arroz"),
        producto(17, "Onoto", "Especias", 11, 1.5, "kg", "Achiote: da color a guisos y arroz"),
        producto(18, "Linaza", "Granos y cereales", 6.5, 3, "kg", "Para batidos, avena y panes"),
        producto(19, "Ajonjolí", "Granos y cereales", 8, 2.5, "kg", "Sésamo para panes y ensaladas"),
        producto(20, "Nueces", "Maní y frutos secos", 26, 1.5, "kg", "Para tortas y ensaladas"),
        producto(21, "Bolsa reutilizable", "Otros", 1, 40, "unidad", "Bolsa de tela para llevar la compra"),
        producto(22, "Miel de abejas", "Otros", "A consultar", 4, "frasco", "Sin precio fijo: no se vende en el kiosko"),
      ],
    },
    "market@demo.test": {
      uid: "mkt03",
      clave: "demo1234",
      ficha: {
        name: "Max",
        company: "Corner Market",
        country: "United States",
        color: "",
        tone: "Directo",
        voice: "",
        lang: "inglés",
        tags: "",
        restrictions: "Tutea al cliente. Responde de forma breve. No uses emojis",
        role: "",
        companyInfo: { biz: "Neighborhood convenience store", does: "Snacks, drinks and basics", mission: "", values: "", vision: "" },
        socials: { instagram: "", facebook: "", linkedin: "", whatsapp: "" },
        Last_update: "01-12-2026",
      },
      inventario: [
        producto(1, "Sparkling water", "Drinks", 1.75, 30, "bottle", "Lime, 500 ml"),
        producto(2, "Orange juice", "Drinks", 3.25, 12, "bottle", "Fresh squeezed"),
        producto(3, "Trail mix", "Snacks", 12, 4, "kg", "Nuts, seeds and dried fruit"),
        producto(4, "Dark chocolate bar", "Snacks", 2.9, 20, "unit", "70% cocoa"),
      ],
    },
    // Cuenta recién creada en Firebase: entra, pero todavía no cargó nada en ANA.
    "nueva@demo.test": { uid: "nueva04", clave: "demo1234", ficha: null, inventario: null },
  };
}

/**
 * Arranca el simulador. `segundosToken` permite probar la renovación con tokens que duran poco.
 * Devuelve la URL, las cuentas (para inspeccionarlas en las pruebas) y cómo apagarlo.
 */
export async function iniciarSimulador({ puerto = 5055, proyecto = process.env.FIREBASE_PROJECT_ID || "ana-demo-c6a27", segundosToken = 3600, silencio = false } = {}) {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const kid = randomBytes(8).toString("hex");
  const cuentas = cuentasDeEjemplo();
  const renovaciones = new Map(); // token de renovación -> correo
  /** peticiones recibidas, para que las pruebas comprueben qué se pidió */
  const registro = [];
  const estado = { apagado: false };

  const firmar = (correo) => {
    const c = cuentas[correo];
    const ahora = Math.floor(Date.now() / 1000);
    const cuerpo = `${b64({ alg: "RS256", kid, typ: "JWT" })}.${b64({
      iss: `https://securetoken.google.com/${proyecto}`,
      aud: proyecto,
      sub: c.uid,
      user_id: c.uid,
      email: correo,
      iat: ahora,
      auth_time: ahora,
      exp: ahora + segundosToken,
      ...(c.empresa ? { empresa: c.empresa } : {}),
    })}`;
    return `${cuerpo}.${createSign("RSA-SHA256").update(cuerpo).sign(privateKey).toString("base64url")}`;
  };

  /** Cuenta de la petición según su token, como hace ANA-AI. null si no hay sesión válida. */
  const cuentaDe = (req) => {
    const token = (req.headers.authorization || "").replace(/^Bearer /, "");
    const partes = token.split(".");
    if (partes.length !== 3) return null;
    try {
      if (!createVerify("RSA-SHA256").update(`${partes[0]}.${partes[1]}`).verify(publicKey, Buffer.from(partes[2], "base64url"))) return null;
      const d = JSON.parse(Buffer.from(partes[1], "base64url").toString("utf8"));
      if (d.exp < Date.now() / 1000) return null;
      const correo = d.email;
      return cuentas[correo] && !cuentas[correo].desactivada ? { correo, clave: d.empresa || `cuenta_${d.sub}` } : null;
    } catch {
      return null;
    }
  };

  const leer = (req) =>
    new Promise((resolve) => {
      let datos = "";
      req.on("data", (t) => (datos += t));
      req.on("end", () => resolve(datos));
    });

  const servidor = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    const enviar = (codigo, cuerpo) => {
      res.writeHead(codigo, { "Content-Type": "application/json" });
      res.end(JSON.stringify(cuerpo));
    };
    registro.push(`${req.method} ${url.pathname}`);
    if (estado.apagado) return enviar(503, { Error: "servidor apagado (simulado)" });
    try {
      // ---------- Firebase ----------
      if (url.pathname === "/firebase/llaves") return enviar(200, { keys: [{ ...publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" }] });
      if (url.pathname === "/firebase/login" && req.method === "POST") {
        const { email, password } = JSON.parse((await leer(req)) || "{}");
        const c = cuentas[String(email || "").toLowerCase()];
        if (!c || c.clave !== password) return enviar(400, { error: { code: 400, message: "INVALID_LOGIN_CREDENTIALS" } });
        if (c.desactivada) return enviar(400, { error: { code: 400, message: "USER_DISABLED" } });
        const correo = String(email).toLowerCase();
        const renovar = randomBytes(24).toString("base64url");
        renovaciones.set(renovar, correo);
        return enviar(200, { idToken: firmar(correo), refreshToken: renovar, localId: c.uid, email: correo, expiresIn: String(segundosToken) });
      }
      if (url.pathname === "/firebase/token" && req.method === "POST") {
        const renovar = new URLSearchParams(await leer(req)).get("refresh_token") || "";
        const correo = renovaciones.get(renovar);
        if (!correo) return enviar(400, { error: { code: 400, message: "INVALID_REFRESH_TOKEN" } });
        if (cuentas[correo].desactivada) return enviar(400, { error: { code: 400, message: "USER_DISABLED" } });
        return enviar(200, { id_token: firmar(correo), refresh_token: renovar, expires_in: String(segundosToken), user_id: cuentas[correo].uid });
      }

      // ---------- ANA-AI ----------
      const m = /^\/(empresa|inventario)\/(search|update)\/([^/]+)$/.exec(url.pathname);
      if (m) {
        const sesion = cuentaDe(req);
        if (!sesion) return enviar(401, { Error: "SESION REQUERIDA" });
        if (decodeURIComponent(m[3]).toLowerCase() !== sesion.clave.toLowerCase()) return enviar(403, { Error: "SIN PERMISO PARA ESA EMPRESA" });
        const c = cuentas[sesion.correo];
        if (m[1] === "empresa" && m[2] === "search" && req.method === "GET") return c.ficha ? enviar(200, c.ficha) : enviar(404, "NOT FOUND");
        if (m[1] === "inventario") {
          const completo = () => ({
            companies: [{ name_company: c.ficha?.company ?? "", sector: "", last_update: "01-12-2026", details: { description: "", employees_count: "", location: "" }, inventory: c.inventario }],
          });
          if (m[2] === "search" && req.method === "GET") return c.inventario ? enviar(200, completo()) : enviar(404, "NOT FOUND");
          if (m[2] === "update" && req.method === "PUT") {
            if (!c.inventario) return enviar(404, "NOT FOUND");
            const cuerpo = JSON.parse((await leer(req)) || "{}");
            // como ANA-AI: exige la misma estructura que devuelve
            const compania = cuerpo.companies[0];
            void [compania.name_company, compania.sector, compania.details.description, compania.details.employees_count, compania.details.location];
            c.inventario = [...compania.inventory];
            return enviar(200, completo());
          }
        }
      }
      return enviar(404, "NOT FOUND");
    } catch (e) {
      return enviar(400, { Error: `error interno en la API : ${e.message}` });
    }
  });

  await new Promise((resolve, reject) => servidor.once("error", reject).listen(puerto, "127.0.0.1", resolve));
  const direccion = `http://127.0.0.1:${servidor.address().port}`;
  if (!silencio) {
    console.log(`\nANA simulada en ${direccion}`);
    console.log("Cuentas de ejemplo (contraseña: demo1234):");
    for (const [correo, c] of Object.entries(cuentas)) console.log(`  ${correo.padEnd(22)} ${c.ficha?.company ?? "(cuenta nueva, sin datos)"}`);
    console.log(`\nEn otra terminal:  ANA_SIMULADOR_URL=${direccion} npm run dev\n`);
  }
  return { url: direccion, cuentas, registro, estado, cerrar: () => new Promise((r) => servidor.close(r)) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await iniciarSimulador({ puerto: Number(process.env.PUERTO) || 5055, segundosToken: Number(process.env.SIM_TOKEN_SEGUNDOS) || 3600 });
}
