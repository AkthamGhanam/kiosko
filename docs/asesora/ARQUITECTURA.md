# Asesora 3D: arquitectura del kiosko solo por voz

Prototipo en `/asesora` (cuenta con sesión) y `/asesora?demo=1&teclado=1` (catálogo de ejemplo, sin red ni claves). Convive con el kiosko actual (`/`) y reutiliza su sesión, su catálogo por cuenta, sus proveedores de LLM y su voz de ElevenLabs.

| Conversación | Catálogo abierto | Foco en «el segundo» | Filtro «solo las negras» | Catálogo cerrado |
|---|---|---|---|---|
| ![](1-conversacion.jpg) | ![](2-catalogo.jpg) | ![](3-foco.jpg) | ![](4-filtro.jpg) | ![](5-cerrado.jpg) |

Capturas reales del prototipo en 1080×1920 (Chromium sin GPU, placeholder geométrico en lugar del avatar final).

## 1. Crítica antes de construir

El pedido es sólido en lo espacial (la asesora nunca desaparece, el catálogo convive con ella) y en lo técnico (LLM que controla la UI con herramientas). Hay cinco puntos donde "100 % voz, cero toque" choca con personas reales. Se mantiene el paradigma y se mitiga cada uno sin poner un solo botón en pantalla.

| Riesgo | Por qué importa | Mitigación aplicada / recomendada |
|---|---|---|
| **Personas que no pueden hablar o no oyen bien** (mudez, afasia, sordera, tartamudez, acento fuerte) | Un canal único excluye. La Directiva Europea de Accesibilidad (EAA, vigente desde junio de 2025) exige para terminales de autoservicio más de un canal sensorial; en Colombia la Ley 1618 apunta en la misma dirección. Aunque hoy operen en Venezuela y Colombia, es el estándar que un cliente grande va a pedir. | **Subtítulo** de lo que dice la asesora, activo por defecto (aplicado). **Continuar en el móvil**: un QR que abre la misma sesión en el teléfono del cliente; el kiosko sigue sin tocarse (recomendado, siguiente paso). Si un contrato exige un control físico, un botón táctil *fuera* de la pantalla (no rompe el "zero-touch UI"). |
| **Ruido del local** | Un centro comercial ronda 65–75 dB. El reconocimiento del navegador falla mucho con ruido y con varias voces a la vez. | Micrófono en arreglo con *beamforming* y cancelación de eco por hardware (tipo XMOS/ReSpeaker), apuntando a ~1 m del frente. VAD local antes de mandar audio. Frases de la asesora que piden confirmación corta cuando la transcripción viene dudosa. |
| **Privacidad** | Un micrófono siempre abierto en un sitio público graba a quien pasa. La Web Speech API de Chrome manda el audio a Google. | Prototipo: solo para desarrollo. Producción: VAD en el equipo y STT propio, el audio no se guarda, solo el texto de la sesión y se borra al reiniciar. Presencia con sensor sin imagen (radar mmWave/ToF), **no cámara**. Un aviso físico impreso: "Este kiosko escucha cuando le hablas". El prompt prohíbe repetir datos personales en voz alta. |
| **Descubribilidad** (Norman: sin significantes no hay *affordance*) | Sin botones, el cliente no sabe qué puede pedir. El primer segundo decide si habla o se va. | Tarjetas **numeradas** y en **una sola columna**, para que "el segundo" sea inequívoco (en 2×2 no lo es). Una línea de ayuda sobre el catálogo con ejemplos sacados de lo que hay en pantalla («di "el 2", "solo negro", "más" o "cierra"»). Saludo proactivo cuando el sensor detecta a alguien. |
| **Sesión heredada** (fallo del kiosko actual) | El siguiente cliente heredaba el pedido con el micrófono abierto. | Reinicio por inactividad con aviso ("¿Sigues ahí?" a los 20 s, reinicio 10 s después) y reinicio inmediato si el sensor dice que la persona se fue (4 s). Ver `lib/asesora/presencia.ts` y sus pruebas. |

Dos ajustes al planteamiento original, con su razón:

1. **CATALOG_VIEW no es un estado hermano de SPEAKING.** La asesora habla *mientras* el catálogo está abierto. Con una lista plana uno de los dos se pierde. Se modela como statechart con regiones paralelas (ver [MAQUINA_DE_ESTADOS.md](MAQUINA_DE_ESTADOS.md)).
2. **"X = -1.2" se expresa como fracción del encuadre** (`-0,29·ancho`), no en unidades fijas. Así la misma escena sirve en 1080×1920, en 2160×3840 y en una ventana de desarrollo. A -1/3 exacto el hombro se sale del borde al girar el torso.

## 2. Stack

| Capa | Elección | Por qué |
|---|---|---|
| App | **Next.js 15 + React 19** (el repo actual) | Misma sesión, mismas rutas de API, mismo despliegue en Vercel. La escena se carga solo en el cliente (`dynamic(..., { ssr: false })`). |
| 3D | **three 0.187 + @react-three/fiber 9 + @react-three/drei 10** | R3F 9 es la versión para React 19. drei aporta `ContactShadows`, `Environment` con `Lightformer` (luz de estudio sin descargar HDR: el kiosko se ve igual sin internet), `Html`, `useGLTF`, `useAnimations`, `PerformanceMonitor`. |
| Interpolación | **maath** (`easing.damp3`, `dampAngle`) | Amortiguado crítico independiente de los FPS: con `smoothTime 0,2` la asesora llega al lateral en ~0,7 s y se puede interrumpir a mitad sin saltos. framer-motion-3d está abandonado. |
| Estado | **Zustand 5** (vanilla store + hook) | La máquina se lee fuera de React (orquestador de voz) y dentro con selectores, sin re-render de la escena. El kiosko actual usa `useSyncExternalStore` sin librería; aquí Zustand vale sus 1 kB porque la máquina tiene suscriptores no-React. |
| Boca y gestos | Objeto mutable `boca` leído en `useFrame` | 60 actualizaciones por segundo no deben pasar por React. |
| Tarjetas | DOM anclado a puntos 3D (`<Html>` sin `transform`) | Texto nítido a 4K, legible por lectores de pantalla, mismas coordenadas que la asesora (así ella puede señalar). `pointer-events: none`. |
| Validación | **Zod** | Cada argumento que inventa el LLM se valida antes de tocar la pantalla. |

## 3. Pipeline de voz

```
            ┌──────────── navegador del tótem ────────────┐                 ┌──────── servidor ────────┐
 micrófono ─► VAD local ─► STT streaming ─► FRASE ──► máquina ──► POST /api/asesora ─► LLM + herramientas UI
 (array)      (Silero)     (parciales→onda)           de estados                       (Groq → Gemini → local)
                                                       ▲    │                            │ valida con Zod,
 parlante ◄── audio ◄── TTS streaming + tiempos ◄──────┘    │ RESPUESTA {texto, vista}   │ ejecuta contra el
 boca/visemas ◄── alineación por carácter                   └────────────────────────────┘ catálogo de la cuenta
```

**Hoy en el prototipo:** escucha con Web Speech API (Chrome/Edge), cerebro en `/api/asesora` con los proveedores que ya usa el kiosko (`lib/llm.ts`), voz por `/api/tts` (ElevenLabs) con la línea de visemas estimada y **estirada a la duración real del audio**, más volumen por `AnalyserNode`. Sin sesión o sin red, todo cae al intérprete local en el navegador.

**Producción recomendada (cascada, no speech-to-speech):**

1. **VAD local** (Silero VAD en ONNX/WebAssembly) decide cuándo hay voz y cuándo terminó la frase (~300–500 ms de silencio). Nada sale del equipo mientras no haya voz.
2. **STT en streaming** por WebSocket (ElevenLabs Scribe en tiempo real, Deepgram o Azure) con el vocabulario del catálogo como pista.
3. **LLM con function calling** (el mismo `turnoAsesora`). Respuesta y herramientas en un paso; la pantalla cambia en cuanto llega la herramienta, antes de que empiece el audio.
4. **TTS en streaming con tiempos**: ElevenLabs *stream with timestamps* devuelve la alineación por carácter; `desdeAlineacion()` la convierte a visemas. Azure Speech emite visemas directamente.

Se elige cascada en vez de un modelo voz-a-voz (Realtime/Live) porque necesitamos el texto exacto para subtítulos, tiempos por carácter para la boca, control determinista de la UI y poder cambiar cada proveedor por separado. Si la latencia lo exige más adelante, un voz-a-voz con herramientas encaja detrás de las mismas interfaces `Oido`/`Voz`.

**Presupuesto de latencia** (fin de la frase → primer sonido), cifras orientativas a validar en el local:

| Tramo | Objetivo |
|---|---|
| Fin de frase (VAD) | 300–500 ms |
| STT final | 100–250 ms |
| LLM primer token / herramienta | 250–600 ms |
| TTS primer audio | 150–300 ms |
| **Total** | **≈ 0,8–1,6 s** |

Durante ese tiempo el halo muestra *procesando* (arco que gira) y la cabeza mira hacia arriba: la espera se ve, no se siente como un cuelgue. Por encima de 2,5 s la asesora debería decir una muletilla breve ("Déjame ver…").

**Semidúplex en el prototipo:** el micrófono se cierra mientras la asesora habla; sin cancelación de eco se escucharía a sí misma. Interrumpirla (*barge-in*) requiere AEC por hardware; con eso se cambia una línea en `transicion()` (aceptar `VOZ_DETECTADA` en `HABLANDO` y callar la voz).

## 4. Escena

- **Encuadre:** cuerpo entero, cámara a 5,1 m con 32° de campo, mirando a 1,02 m de altura. Fondo blanco hueso → gris perla en CSS (el canvas es transparente), luz de estudio con tres `Lightformer`, una direccional con sombra y `ContactShadows` en el suelo.
- **Transición:** al abrir el catálogo la asesora se desplaza a `-0,29·ancho` y gira el torso ~20° hacia las tarjetas; la cabeza compensa ese giro para mantener el contacto visual. Al enfocar una tarjeta, mira la tarjeta 1,2 s y vuelve al cliente, y su brazo izquierdo apunta a la tarjeta (ángulo calculado en el espacio del torso).
- **Estado sin texto** (`Halo.tsx`): cada estado se distingue por forma y movimiento, no solo por color. Reposo = anillo tenue que respira; escuchando = anillo nítido con ondas hacia fuera e inclinación de cabeza; procesando = arco que gira; hablando = el anillo late con la voz.
- **Rendimiento:** `PerformanceMonitor` baja la resolución interna antes que los cuadros; una sola luz con sombra; geometrías compartidas. Respeta `prefers-reduced-motion`.

### Avatar definitivo (.glb)

`/asesora?glb=/modelos/asesora.glb` o `NEXT_PUBLIC_ASESORA_GLB`. El componente `CuerpoGLB` espera:

- Clips: `Idle`, `Listening`, `Thinking`, `Talking`, `Pointing` (también acepta los nombres en español). Fundido de 0,35 s entre clips.
- Morph targets de visemas con la convención Oculus (`viseme_sil`, `viseme_PP`, `viseme_aa`, `viseme_O`…) y, opcional, `jawOpen`.
- Hueso de cabeza `Head` o `mixamorigHead` para la compensación de mirada.
- Presupuesto: ≤ 60 k triángulos, texturas 2K en KTX2, Draco o Meshopt. Probado solo a nivel de tipos: **falta un modelo real para validarlo**.

## 5. Puesta en marcha del tótem

- Chrome o Edge en modo kiosko, con permisos fijados por política para que nadie tenga que tocar nada: `--kiosk --autoplay-policy=no-user-gesture-required` y la política `AudioCaptureAllowedUrls` con el dominio del kiosko. Sin eso, el navegador exige un toque para sonar y pedir el micrófono, y el paradigma "cero toque" se rompe en el primer arranque.
- Sensor de presencia (opcional, recomendado) publicando `{"hay": true|false}` en `ws://127.0.0.1:8765` → `/asesora?sensor=ws`.
- La cuenta inicia sesión una vez en `/` como hoy; `/asesora` usa esa misma sesión.

## 6. Mapa de archivos

```
app/asesora/                 página (parámetros: demo, teclado, sensor, glb, subtitulos)
app/api/asesora/route.ts     GET catálogo y perfil de la cuenta · POST un turno de conversación
components/asesora/          escena R3F: Escena, Asesora (placeholder + GLB), Halo, Catalogo, disposición, CSS
lib/asesora/maquina.ts       statechart (puro) + store Zustand
lib/asesora/herramientas.ts  definiciones de function calling, validación Zod y ejecución
lib/asesora/catalogo.ts      búsqueda, filtros y paginación (puro)
lib/asesora/agente.ts        turno en el servidor: LLM → herramientas → respuesta, con respaldo local
lib/asesora/local.ts         intérprete local (demo y respaldo)
lib/asesora/prompt.ts        system prompt por cuenta y por pantalla
lib/asesora/voz.ts           Oido/Voz: Web Speech, ElevenLabs por /api/tts, entrada manual
lib/asesora/visemas.ts       grafema→visema, alineación ElevenLabs, estimación
lib/asesora/presencia.ts     reinicio por inactividad y sensores de presencia
lib/asesora/orquestador.ts   une máquina, voz, cerebro y vigilante
tests/asesora.test.ts        29 pruebas: catálogo, herramientas, intérprete, máquina, inactividad, visemas, prompt
```

## 7. Qué falta para producción

1. Avatar .glb real con visemas y clips, y validar `CuerpoGLB` con él.
2. STT en streaming con VAD local (sustituye a Web Speech: privacidad y ruido).
3. TTS con tiempos por carácter en `/api/tts` (hoy los visemas se estiman y se ajustan a la duración).
4. Unir las herramientas visuales con las de pedido del kiosko actual (`agregar_al_carrito`, `confirmar_pedido`) en un solo agente.
5. QR "continuar en el móvil" como segunda vía accesible.
6. Prueba en el local con ruido real: tasa de error del STT, latencia de punta a punta, y cuántas personas abandonan sin hablar en los primeros 5 s.
