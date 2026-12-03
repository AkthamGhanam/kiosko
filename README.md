# Kiosko

Kiosko digital de autoservicio con un asistente de voz. No pertenece a ninguna empresa: **se arma con los datos de la cuenta de ANA que inicia sesión**. Otra cuenta, otro kiosko: otro asistente, otra información, otro catálogo y otros pedidos, sin nada en común.

El cliente pide hablando (no hay teclado: nadie escribe en un kiosko) o tocando el menú; el asistente entiende, recomienda, arma el pedido y, al confirmar, las existencias se descuentan en el inventario de esa empresa en ANA.

| Acceso | Inicio | Pedido por voz | Menú | Comprobante |
|---|---|---|---|---|
| ![Acceso](docs/acceso.jpg) | ![Inicio](docs/inicio.jpg) | ![Pedido](docs/pedido.jpg) | ![Menú](docs/menu.jpg) | ![Comprobante](docs/comprobante.jpg) |

| El mismo kiosko con otra cuenta | Una cuenta en inglés | Horizontal | Pedidos de la cuenta (`/admin`) |
|---|---|---|---|
| ![Otra cuenta](docs/otra-cuenta.jpg) | ![Inglés](docs/ingles.jpg) | ![Horizontal](docs/horizontal.jpg) | ![Panel](docs/panel.jpg) |

Las capturas usan las cuentas de ejemplo de `npm run demo` y el campo de texto de pruebas (`?teclado=1`).

## En producción

Vercel publica la rama `main` en **https://kiosko-eta.vercel.app** (Postgres de Neon). Al abrirlo pide iniciar sesión con una cuenta de ANA; no hay una tienda de ejemplo pública.

Ponerlo a funcionar en un local:

1. Abre esa dirección en la pantalla del local, en Chrome o Edge. Desde el panel de ANA se llega con *Conexiones → Kiosko → Abrir kiosko*.
2. Inicia sesión con el correo y la contraseña del panel. Se hace una sola vez por equipo.
3. Toca la pantalla y permite el micrófono cuando el navegador lo pida.
4. Deja el navegador en pantalla completa (o en modo kiosko), para que no se vean la barra de direcciones ni las pestañas.

## Qué sale de cada cuenta

El kiosko no trae nombres, colores, productos ni frases de nadie. Todo lo propio llega de lo que la empresa cargó en su panel de ANA ([ANA-orb](https://github.com/AkthamGhanam/ANA-orb)) y guarda el servidor [ANA-AI](https://github.com/AkthamGhanam/ANA-AI):

| En el kiosko | De dónde sale (ficha de la cuenta en ANA) |
|---|---|
| Nombre del asistente | `name` |
| Nombre de la empresa (cabecera y comprobante) | `company` |
| Idioma en que habla, escucha y se ven los textos (español, inglés, portugués o el del cliente) | `lang` |
| Tono, trato de tú o de usted, saludo e indicaciones | `tone` y `restrictions` |
| Rol con el que se presenta | `role` |
| Lo que sabe de la empresa (horario, ubicación, qué ofrece, redes) | `companyInfo`, `socials`, `country` |
| Catálogo, categorías, descripciones | inventario: `item`, `category`, `description` |
| Precio, moneda y unidad de venta (kg, unidad, caja, litro…) | `price`, `coin`, `unit` |
| Existencias | `stock` (vacío = no se llevan existencias; siempre disponible) |

Una cuenta recién creada, sin ficha ni inventario, entra igual: el asistente se llama ANA, habla español y el menú está vacío hasta que cargue productos. Un producto sin precio numérico ("A consultar") no se ofrece.

Los cambios hechos en el panel de ANA llegan solos al kiosko en un minuto como mucho (`ANA_SINCRONIZAR_SEGUNDOS`), sin recargar la página.

### Qué funciona hoy y qué depende de los otros repositorios

El kiosko usa solo rutas que ANA-AI ya tiene, así que lo de la tabla de arriba funciona sin cambiar nada más. Lo que sigue depende de cambios en los otros dos repositorios:

| Qué | Dónde se resuelve | Mientras tanto |
|---|---|---|
| Que el panel no pise las existencias que descontó el kiosko | ANA-orb: el panel lee el inventario del servidor antes de guardar (versión que trae la tarjeta *Kiosko* en Conexiones) | Con un panel anterior, guardar el inventario después de una venta vuelve a escribir las existencias viejas |
| Descontar existencias por producto, sin leer y reescribir el inventario | ANA-AI: ruta `POST /inventario/descontar/<cuenta>` | El kiosko lee el inventario, resta lo vendido y lo guarda completo |
| Ver los pedidos del kiosko en el panel y que ANA sepa cuánto se vendió | ANA-AI: rutas `/kiosko/pedidos/<cuenta>` | Los pedidos se ven en `/admin` de este kiosko |
| Datos de pago en el comprobante, saludo y voz propios del kiosko | ANA-AI: bloque `kiosko` en la ficha (el panel ya lo envía) | El comprobante pide pagar en caja con el número de orden; saluda con el saludo del asistente; todas las cuentas usan la voz de `ELEVENLABS_VOICE_ID` |

Cuando ANA-AI tenga esas rutas, este kiosko necesita un cambio pequeño para usarlas (hoy no las llama).

## Sesión: una cuenta por kiosko

- Se entra con **el mismo correo y contraseña del panel de ANA** (Firebase Authentication, mismo proyecto). No hay registro.
- La sesión queda abierta en ese equipo y se renueva sola; si la cuenta se desactiva o cambia de contraseña, el kiosko vuelve a la pantalla de acceso (en una hora como máximo).
- Los tokens viajan en cookies `httpOnly`: la página nunca los ve. El servidor verifica la firma del token en cada petición y saca de él la cuenta (`cuenta_<uid>`, o el claim `empresa` si varias cuentas comparten una empresa), con el mismo criterio que ANA-AI. **Ninguna ruta acepta la cuenta desde el navegador**, así que una cuenta no puede leer ni tocar productos, pedidos ni voz de otra.
- **Modo gestión:** mantén pulsado 1 segundo el nombre de la empresa (arriba a la izquierda). Pide la contraseña de la cuenta y permite actualizar los datos, ver los pedidos (`/admin`) o cerrar la sesión. Un cliente no puede sacar al kiosko de la cuenta.

## El orbe

En lugar de un personaje, el asistente es una esfera de partículas dibujada en un `<canvas>` (sin librerías 3D). Tiene cuatro estados y pasa de uno a otro sin saltos:

| Estado | Qué hace |
|---|---|
| Reposo | Respira y gira despacio |
| Escuchando | Se recoge y vibra en anillos con el volumen del micrófono |
| Pensando | Gira más rápido y una banda de luz la recorre de polo a polo |
| Hablando | Se expande con cada sílaba, siguiendo el volumen real de la voz |

Es neutro a propósito: luz sobre grafito, sin colores de marca. Respeta "reducir movimiento" del sistema. El código está en `components/orbe/Orbe.tsx`; el color sale de `--color-orbe` en `app/globals.css`.

## Asesora 3D (solo voz, prototipo)

En `/asesora` hay una segunda experiencia: una asesora 3D (React Three Fiber) que se atiende **solo hablando**. Cuando el cliente pide ver productos, ella se desplaza al tercio izquierdo y el catálogo aparece a su lado en tarjetas numeradas; "el segundo", "solo los negros", "muéstrame más" o "cierra" la manejan por voz. El LLM controla la pantalla con herramientas (function calling) validadas en el servidor, y la sesión se reinicia sola por inactividad o cuando la persona se va.

- Probar sin cuenta ni claves: `npm run dev` y abrir `http://localhost:3000/asesora?demo=1&teclado=1`.
- Con la sesión de la cuenta abierta en `/`, `/asesora` usa su catálogo, su asistente y su voz.
- Arquitectura, riesgos del "cero toque" y puesta en marcha: [`docs/asesora/ARQUITECTURA.md`](docs/asesora/ARQUITECTURA.md). Máquina de estados y herramientas: [`docs/asesora/MAQUINA_DE_ESTADOS.md`](docs/asesora/MAQUINA_DE_ESTADOS.md). System prompt: [`docs/asesora/SYSTEM_PROMPT.md`](docs/asesora/SYSTEM_PROMPT.md).

## Instalación

Requisitos: Node.js 20 o superior. Para la voz, Chrome o Edge.

```bash
npm install
npm run setup     # crea .env y la base local
npm run dev       # http://localhost:3000
```

Sin configurar nada, el kiosko se conecta al mismo servidor de ANA y al mismo inicio de sesión que usa el panel: entra con una cuenta real.

### Probar sin cuentas reales

`npm run demo` levanta una ANA simulada (hace de Firebase y de ANA-AI, con datos en memoria):

```bash
npm run demo
```

```bash
ANA_SIMULADOR_URL=http://127.0.0.1:5055 npm run dev
```

Cuentas de ejemplo (contraseña `demo1234`): `cafe@demo.test` (cafetería, por unidades, tutea), `especias@demo.test` (tienda al peso, de usted), `market@demo.test` (en inglés) y `nueva@demo.test` (cuenta vacía). Abre `http://localhost:3000/?teclado=1` para escribir en vez de hablar.

Sin claves de IA todo funciona con el intérprete local de pedidos (en español). Para producción: `npm run build && npm start`.

## Variables de entorno

Todo está documentado en [`.env.example`](.env.example). Lo principal:

| Variable | Para qué |
|---|---|
| `DATABASE_URL` | SQLite local (`file:./dev.db`) o Postgres. |
| `ANA_API_URL` | Servidor de ANA-AI. Por defecto, el mismo del panel. |
| `FIREBASE_PROJECT_ID`, `FIREBASE_API_KEY` | Proyecto de Firebase del inicio de sesión. Por defecto, el del panel. |
| `ANA_DESCONTAR_INVENTARIO` | `0` para que el kiosko no escriba existencias en ANA. |
| `ANA_SIMULADOR_URL` | Usa la ANA simulada en lugar de los servicios reales. |
| `GROQ_API_KEY`, `GEMINI_API_KEY`, `LLM_PROVEEDORES` | IA del asistente (Groq, respaldo Gemini, respaldo local). |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID` | Voz de mejor calidad para hablar y transcribir. |
| `NEXT_PUBLIC_MIN_GRAMOS` | Lo mínimo que se vende de un producto por kilo o litro (100). |

Las claves solo se leen en el servidor y las rutas de voz e IA exigen sesión: nadie de fuera puede gastarlas.

## Cómo funciona

```
Panel de ANA (ANA-orb) ──► ANA-AI: ficha e inventario de cada cuenta
                               ▲  GET /empresa/search/<cuenta>
                               │  GET /inventario/search/<cuenta>
                               │  PUT /inventario/update/<cuenta>   (descontar lo vendido)
                               │        con el token de la sesión
Cliente (voz / toque)          │
   │                           │
   ▼                           │
Kiosko (Next.js) ──cookie──► Servidor del kiosko ──► lib/ana: sesión, perfil, sincronización
   ▲  orbe + voz                │
   │                            ├─► lib/agente: Groq → Gemini → intérprete local
   │                            │      herramientas validadas con Zod: buscar_productos · agregar_al_carrito ·
   │                            │      quitar_del_carrito · cambiar_cantidad · ver_carrito · vaciar_carrito ·
   │                            │      sugerir_productos · agregar_sugerencia · abrir_menu · confirmar_pedido
   └── carrito, respuesta, ◄────┤
       comprobante              └─► Base del kiosko (Prisma): copia del catálogo, pedidos y frases no entendidas,
                                    cada fila con su cuenta
```

Decisiones importantes:

- **El modelo no calcula ni escribe.** Solo elige herramientas. Precios, totales y existencias los calcula el servidor con el catálogo de la cuenta. El prompt se arma en cada mensaje con el perfil y el catálogo de esa cuenta y de ninguna otra (`lib/agente/index.ts`).
- **Cualquier unidad de venta.** Las cantidades se guardan como enteros en milésimas de la unidad del producto (250 g de algo por kilo son 250; 2 cajas son 2000) y el dinero en centavos (`lib/unidades.ts`, `lib/dinero.ts`). "Medio kilo", "200 gramos", "dos", "una docena" o "un café" se convierten a la unidad de cada producto; si no corresponde ("200 gramos de capuchino") o falta la cantidad ("un café en grano", que se vende por kilo), el asistente pregunta.
- **Cualquier moneda.** Se usa la que la empresa escribió en cada producto. Si el inventario mezcla monedas, el total se muestra por moneda en vez de sumarlas.
- **Confirmación segura.** `confirmar_pedido` solo funciona si el asistente ya había pedido confirmación antes del mensaje del cliente; un "sí / confirmo" se cierra sin pasar por la IA.
- **Descuento atómico.** Cada línea descuenta con un `UPDATE ... WHERE stock >= cantidad` dentro de una transacción: dos kioskos de la misma cuenta nunca dejan las existencias en negativo. Cada cuenta lleva su propia numeración de órdenes (A-0001…).
- **Existencias con ANA.** ANA es la fuente. Lo vendido queda como "pendiente" hasta que se descuenta en el inventario de ANA; mientras tanto, lo disponible es *existencias de ANA − pendiente*. Si ANA no responde, el kiosko sigue vendiendo con la última copia y reintenta después (`lib/ana/sincronizar.ts`).

> **Límite conocido.** ANA-AI hoy solo permite reemplazar el inventario completo, así que el kiosko lo lee, resta lo vendido y lo vuelve a guardar. Entre esa lectura y ese guardado hay un instante en el que un guardado del panel puede cruzarse. Además, un panel que no lea el inventario del servidor antes de guardar vuelve a escribir las existencias que tenía en el navegador. Ver [qué depende de los otros repositorios](#qué-funciona-hoy-y-qué-depende-de-los-otros-repositorios).

### Estructura

```
app/                 páginas y API (kiosko en /, pedidos de la cuenta en /admin)
middleware.ts        renueva la sesión antes de que caduque
components/          interfaz del kiosko, acceso, comprobante, modo gestión y panel
components/orbe/     el orbe del asistente
lib/ana/             conexión con ANA: sesión (Firebase), ficha → perfil, inventario, sincronización
lib/agente/          asistente: prompt por cuenta, herramientas, intérprete local
lib/unidades.ts      unidades de venta y conversión de cantidades
lib/pedidos.ts       cotizar y confirmar (transacción), siempre dentro de una cuenta
lib/interpretar.ts   parser de pedidos en español (no conoce ningún catálogo)
lib/cliente/         estado, orquestación de la experiencia, voz y pulso del orbe
prisma/              esquema y migraciones
scripts/ana-simulada.mjs   ANA simulada para probar y para las pruebas automáticas
tests/               sesión, conexión con ANA, aislamiento entre cuentas, pedidos, parser y asistente
```

## Voz

| | Con `ELEVENLABS_API_KEY` | Solo con `GROQ_API_KEY` | Sin claves |
|---|---|---|---|
| **Hablar** | ElevenLabs | navegador | navegador |
| **Escuchar** | ElevenLabs Scribe | Groq Whisper | Chrome / Edge |

Se habla y se transcribe en el idioma de la cuenta, y a Whisper se le pasan los nombres de sus productos para que los reconozca. El micrófono graba hasta que el cliente deja de hablar (detección de silencio, máximo 12 s). Cuando el asistente termina con una pregunta, vuelve a escuchar solo; tocar el orbe o el micrófono también sirve para hablar o detenerlo.

El intérprete local entiende cómo habla la gente: muletillas y palabras alargadas ("dame 100 deee pasas"), personas que no pronuncian la r ("quielo 200 de meley"), diminutivos ("un cuartico"), números en palabras, autocorrecciones y lenguaje coloquial. Si no entiende, abre el menú para tocar el producto y guarda la frase en `/admin`.

## Publicar

- **Vercel + Postgres (Neon):** cada pull request tiene su vista previa y `main` es producción. `scripts/vercel-build.mjs` crea las tablas que falten. Solo agrega: las tablas del kiosko anterior (una sola tienda) siguen en el esquema, sin uso, para no borrar pedidos de una base existente. Cuando ya no hagan falta, se quitan del final de `prisma/schema.prisma`.
- **Docker:** el `Dockerfile` guarda la base SQLite en `/data`; monta ahí un volumen.
- Con varios servidores a la vez, el aviso en vivo de `/admin` (SSE) solo llega desde el servidor que registró el pedido; el panel igual se refresca cada 20 s.

## Pruebas

```bash
npm test
npm run lint
```

No necesitan internet, Firebase ni el servidor de ANA: usan la ANA simulada. Cubren la verificación de tokens (alterados, sin firma, de otra cuenta), el aislamiento entre cuentas, la sincronización y el descuento de existencias, los pedidos concurrentes, el asistente de dos cuentas distintas y una batería de frases reales.
