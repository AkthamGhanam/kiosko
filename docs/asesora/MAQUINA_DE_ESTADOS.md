# Asesora 3D: máquina de estados y function calling

Código: `lib/asesora/maquina.ts` (transiciones puras) y `lib/asesora/herramientas.ts` (herramientas). Pruebas en `tests/asesora.test.ts`.

## Por qué tres regiones y no una lista

Los estados pedidos (IDLE, LISTENING, SPEAKING, CATALOG_VIEW) mezclan dos preguntas distintas: *¿qué hace la voz?* y *¿qué se ve?*. La asesora habla con el catálogo abierto, y escucha con el catálogo abierto. Con una lista plana habría que duplicar estados (SPEAKING_CON_CATALOGO, LISTENING_CON_CATALOGO…) o perder información. Se resuelve con un statechart de tres regiones paralelas:

```mermaid
stateDiagram-v2
    state "Kiosko" as K {
        state "sesion" as S {
            [*] --> ESPERANDO
            ESPERANDO --> ACTIVA: FRASE
            ACTIVA --> COMPROBANDO: AVISO_INACTIVIDAD (20 s en reposo)
            COMPROBANDO --> ACTIVA: FRASE
            COMPROBANDO --> ESPERANDO: REINICIAR (10 s más)
            ACTIVA --> ESPERANDO: REINICIAR (sensor: se fue) / despedida
        }
        --
        state "voz" as V {
            [*] --> REPOSO
            REPOSO --> ESCUCHANDO: VOZ_DETECTADA / PARCIAL
            ESCUCHANDO --> REPOSO: VOZ_PERDIDA
            ESCUCHANDO --> PROCESANDO: FRASE
            REPOSO --> PROCESANDO: FRASE
            PROCESANDO --> HABLANDO: RESPUESTA [turno vigente]
            REPOSO --> HABLANDO: DECIR (saludo, ¿sigues ahí?)
            HABLANDO --> REPOSO: HABLA_FIN
        }
        --
        state "vista" as W {
            [*] --> CONVERSACION
            CONVERSACION --> CATALOGO: mostrar_catalogo
            CATALOGO --> CATALOGO: filtrar / enfocar / cambiar_pagina
            CATALOGO --> CONVERSACION: ocultar_catalogo / finalizar / REINICIAR
        }
    }
```

| Región | Estado | Qué se ve y se oye |
|---|---|---|
| voz | `REPOSO` (IDLE) | Micrófono abierto, nadie habla. Anillo tenue que respira; asesora respira, parpadea, mira a cámara. |
| voz | `ESCUCHANDO` (LISTENING) | El VAD detectó voz. Anillo nítido con ondas; la asesora inclina la cabeza y el torso hacia delante. |
| voz | `PROCESANDO` | Frase final enviada. Arco que gira; la asesora mira un poco hacia arriba. Micrófono cerrado. |
| voz | `HABLANDO` (SPEAKING) | Audio sonando. Anillo que late con la voz, boca con visemas, gesto de mano; subtítulo visible. |
| vista | `CONVERSACION` | Asesora en x = 0. |
| vista | `CATALOGO` (CATALOG_VIEW) | Asesora en el tercio izquierdo, torso girado; tarjetas numeradas 1–4 a la derecha. |
| sesion | `ESPERANDO` | Nadie en conversación. Lo siguiente que se oiga abre una sesión nueva y limpia. |
| sesion | `ACTIVA` | Hay conversación en curso; corre el reloj de inactividad. |
| sesion | `COMPROBANDO` | La asesora preguntó "¿Sigues ahí?". Si nadie responde, reinicio total. |

### Guardas que evitan errores reales

- **Turno vigente.** Cada `FRASE` incrementa `turno`; una `RESPUESTA` con otro número se descarta. El contador **no** vuelve a 0 al reiniciar: la respuesta en vuelo del cliente anterior jamás aparece en la pantalla del siguiente.
- **Semidúplex.** `VOZ_DETECTADA`, `PARCIAL` y `FRASE` se ignoran en `HABLANDO`/`PROCESANDO` (sin AEC, la asesora se escucharía a sí misma).
- **Nunca se corta a nadie.** El vigilante de inactividad solo actúa en `voz = REPOSO`.
- **Reinicio total.** `REINICIAR` borra historial, cierra el catálogo y devuelve la asesora al centro. Solo sobrevive el número de turno.

## Function calling

El LLM no escribe en la pantalla. Pide una herramienta; el servidor valida los argumentos con Zod, la ejecuta contra el catálogo **de la cuenta** y devuelve al modelo un resumen corto de lo que quedó visible (con posiciones), para que hable de lo que el cliente ve.

| Herramienta | Cuándo | Argumentos | Efecto en `vista` |
|---|---|---|---|
| `mostrar_catalogo` | "muéstrame", "qué tienes", "busco…" | `busqueda?`, `categoria?`, `atributos[]?`, `precio_min?`, `precio_max?`, `orden?` | Abre con filtros nuevos. Si nada coincide, muestra todo y avisa. |
| `filtrar_catalogo` | "solo los negros", "menos de 80", "los más baratos" | igual + `reemplazar?` | Suma filtros a los actuales. Si el resultado queda vacío, **no cambia** la pantalla y avisa. |
| `enfocar_producto` | "el segundo", "la última", "háblame de la mochila" | `posicion` (1–4, −1 = última) o `producto_id` | Resalta la tarjeta; la asesora la mira y la señala. |
| `cambiar_pagina` | "muéstrame más", "los anteriores" | `direccion` | Página siguiente/anterior de 4. |
| `ocultar_catalogo` | "cierra", "ya no", "volvamos" | — | Cierra; la asesora vuelve al centro. |
| `finalizar_conversacion` | "eso es todo", "adiós" | — | Cierra y, al terminar de hablar, reinicia la sesión. |

Los errores nunca lanzan excepciones: vuelven al modelo como `{ "error": … }` o `{ "aviso": … }` para que se corrija o se lo explique al cliente.

### Un turno de punta a punta

```mermaid
sequenceDiagram
    participant C as Cliente
    participant N as Navegador (máquina + escena)
    participant S as /api/asesora
    participant L as LLM
    C->>N: "fíltralos por color negro"
    N->>N: FRASE → voz=PROCESANDO, turno=7 (arco que gira)
    N->>S: POST {mensaje, historial, vista}
    S->>S: recalcula la vista con el catálogo de la cuenta (no confía en el navegador)
    S->>L: system prompt (con "Pantalla ahora") + historial + mensaje + herramientas
    L-->>S: tool_call filtrar_catalogo {"atributos":["negro"]}
    S->>S: Zod ✓ → ejecutarUI → vista con 2 productos
    S->>L: resultado {total:2, en_pantalla:[{posicion:1,…},{posicion:2,…}]}
    L-->>S: "Tengo dos en negro: la Ruta y la Ciudad. ¿Te cuento de alguna?"
    S-->>N: {texto, vista, finalizar:false}
    N->>N: RESPUESTA [turno 7 ✓] → voz=HABLANDO, vista=CATALOGO(2)
    N->>C: tarjetas se reordenan + voz con visemas + subtítulo
    N->>N: HABLA_FIN → voz=REPOSO (micrófono abierto)
```

Ejemplo de mensajes que ve el modelo:

```json
{"role":"assistant","tool_calls":[{"id":"c1","type":"function","function":{"name":"filtrar_catalogo","arguments":"{\"atributos\":[\"negro\"]}"}}]}
{"role":"tool","tool_call_id":"c1","content":"{\"catalogo\":\"abierto\",\"total\":2,\"pagina\":1,\"hay_mas\":false,\"en_pantalla\":[{\"posicion\":1,\"id\":\"z1\",\"nombre\":\"Zapatilla Ruta\",\"precio\":\"$89.90\",\"rasgos\":\"negro, running\"},{\"posicion\":2,\"id\":\"z5\",\"nombre\":\"Zapatilla Ciudad\",\"precio\":\"$64.50\",\"rasgos\":\"negro, urbano\"}],\"foco\":null}"}
```

### Respaldo sin LLM

Si no hay proveedor configurado o tarda más de 4,5 s, `responderLocal()` interpreta las órdenes de pantalla más comunes en español (mostrar, filtrar por color/precio/orden, ordinales, más, cerrar, despedida) y responde con frases fijas. El modo demo usa solo esto.
