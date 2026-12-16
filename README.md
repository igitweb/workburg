# Office

Proyecto propio de IGITWEB. Es el sucesor de `proyectos/oficina-visual` y de la idea del "edificio", pero **arranca desde cero**: no se reutiliza código.

## La idea
Una interfaz visual para Claude Code con estilo de juego **pixel art en vista isométrica**: una ciudad que se construye estilo *city builder*. Sirve para usar Claude Code sin saber manejar la terminal.

**Requisito duro:** el comportamiento tiene que ser idéntico al de Claude Code, sobre todo en permisos (aprobar o negar herramientas, modos de permiso, reglas de `settings.json`, hooks y `CLAUDE.md`).

> Lección del intento anterior: el "edificio" corría a los agentes con `bypassPermissions` y una lista propia de acciones sensibles. Eso es justo lo que lo hacía distinto a Claude Code. En Office **no se inventan reglas de permisos**: se usan las de Claude Code tal cual.

## Modelo de negocio
- Se vende la interfaz (app de escritorio).
- Cada usuario instala **su propio Claude Code** en su computadora. Office se conecta a esa instalación y **no pide iniciar sesión** ni toca credenciales.
- *Por definir al terminar el proyecto:* precio (pago único o suscripción) y canal de venta (decisión de Carlos, 2026-12-15).
- ⚠️ **Validar antes de vender:** Anthropic dice que un producto de terceros no puede ofrecer el login de claude.ai ni sus límites de uso sin aprobación previa. Aplica también a lo que se hace con el Agent SDK. Que Office use el Claude Code ya autenticado del usuario es defendible, pero no está claro. Hay que revisar los términos vigentes y, de ser posible, confirmarlo con Anthropic. Opción de respaldo: soportar también una API key propia del usuario.

## Público objetivo
Personas que quieren aprovechar Claude Code sin dominar la terminal. *Falta afinarlo* (¿freelancers, pymes, creadores, equipos pequeños?).

## Marca
Nombre en la interfaz: **Office by igitweb** (decisión de Carlos, 2026-12-15). La identidad visual y el tono están *por definir*. Ojo: el nombre no puede sugerir que es un producto oficial de Anthropic o de Claude.

## Etapa
Idea con alcance definido y arranque desde cero (2026-12-15).

---

## Cómo se ve: la ciudad
Cada pieza de la ciudad corresponde a un concepto real de Claude Code:

| En la ciudad | En Claude Code |
|---|---|
| **Ciudad** | La computadora del usuario |
| **Alcaldía** | Asistente general: carpeta raíz, `~/.claude`, `CLAUDE.md` global y configuración del sistema |
| **Edificio corporativo** | Empresa o proyecto grande: una carpeta con su propio `CLAUDE.md` |
| **Director general** | Agente con el contexto de la empresa |
| **Oficina** | Un proyecto: una carpeta y sus sesiones |
| **Junta general** | El asistente general reparte trabajo a los edificios (orquestación de agentes) |
| **Post-its** | Tareas de las sesiones, juntadas por edificio |

### Primer arranque (onboarding)
1. Se instala Office. La app revisa que Claude Code esté instalado y autenticado, y si falta algo explica cómo resolverlo.
2. Nace el **asistente general**. El usuario le pone nombre y elige su cuerpo, del catálogo o con el editor de personajes.
3. El asistente explica cómo funciona la ciudad y acompaña a construir el primer edificio.

### Elementos
- **Alcaldía:** ahí vive el asistente general. Desde ahí se administra el sistema y se convoca la junta general.
- **Edificios corporativos:** cada uno tiene director general, sala de juntas y oficinas (una por proyecto).
- **Sala de juntas:** tablero de post-its con las tareas de todo el edificio. Cada post-it lleva el color y el nombre de la oficina dueña de la tarea. Incluye pizarra, pantalla y archivero.
- **Oficina:** pizarra, tablero de tareas (solo las suyas), pantalla y archivero.
- **Pizarra:** lienzo visual para exponer ideas con notas, imágenes, flechas, bocetos y referencias. Los agentes que corresponda la leen y la ejecutan. La referencia de funcionalidad es Clonify Studio, pero se construye propia, sin copiar su diseño. Referencia: <https://www.clonify.com/en/studio>. Lo que esa página describe (2026-12-15):
  - Se sueltan en cualquier parte del lienzo clips, notas de voz, fotos y links.
  - El usuario pide en el chat, con sus palabras, lo que quiere; la IA usa el material del lienzo y, antes de arrancar, repite lo que entendió.
  - Las notas de voz cuentan como instrucciones.
  - Produce piezas terminadas: reels con subtítulos, videos largos y presentaciones, armados en la computadora del usuario, sin subir nada.
  - Usa la suscripción de Claude del usuario; imágenes con otros proveedores o llaves propias.

  La página no detalla elementos del lienzo (flechas, formas, marcos, agrupar, exportar). Para Office se propone sumar notas de texto, flechas, bocetos y marcos, y que los agentes lean también cómo están conectados.
- **Pantalla:** visor de videos, presentaciones, navegador, terminal y simuladores.
- **Archivero:** los archivos tal cual están en la computadora, con vista previa en una ventana emergente estilo carpeta.
- **Calles:** conectan edificios. Pueden mostrar visualmente el trabajo que va de un lado a otro.
- **Parques (propuesta):**
  - *Parque de experimentos:* zona sandbox para probar ideas sueltas sin crear un proyecto.
  - *Plaza del reloj:* tareas programadas y agentes trabajando en segundo plano.
  - *Kiosco o mercado:* catálogo de skills, plugins y conectores (MCP) para instalar.

### Editores y catálogos
- Editor de personajes y catálogo de personajes.
- Editor de construcciones (edificios) y su catálogo.
- Editor de oficinas o habitaciones y su catálogo.

### Personalización que sobrevive a las actualizaciones
Todo lo que personalice el usuario (temas, personajes, edificios, layouts y assets) vive **fuera de la app**, en su carpeta de datos (por ejemplo `~/.office/`), como una capa que se aplica encima. Las actualizaciones reemplazan la app pero nunca tocan esa carpeta.

### Botón de sugerencias
Un botón pequeño para mandar sugerencias de cambios a la interfaz. Solo se envía lo que el usuario escribe, nunca código ni archivos, salvo que él lo adjunte. Llegan como issues de GitHub: Office abre la página del issue ya llenado y el usuario lo publica con su cuenta (decisión de Carlos, 2026-12-15). Repo de destino: [`kaayro/office-feedback`](https://github.com/kaayro/office-feedback) (público, creado el 2026-12-15).

### Plataformas
Linux, macOS y Windows.

---

## Decisión técnica
- **Motor: Claude Agent SDK (TypeScript)** ✅ *confirmado por Carlos.*
  - Usa el Claude Code instalado del usuario (`pathToClaudeCodeExecutable`).
  - `settingSources: ['user','project','local']` y el system prompt `claude_code`, para que lea los mismos settings, permisos, hooks y `CLAUDE.md` que la CLI.
  - `canUseTool` muestra el diálogo de permiso dentro del juego. `AskUserQuestion` y los modos de permiso (`default`, `acceptEdits`, `plan`) tienen su equivalente en la UI.
  - Cada agente guarda su identidad (nombre, cuerpo, carpeta y `session_id`) para retomar conversaciones.
- **Requisito de instalación:** que el usuario tenga Claude Code con sesión iniciada, ya sea de terminal o de escritorio. El SDK trae su propio ejecutable de Claude Code y usa la sesión que ya existe en la computadora. *Comprobado en Mac (fase 0):* aquí solo está la app de escritorio, sin `claude` en la terminal, y funcionó sin pedir login. Falta comprobarlo en Windows y Linux.
- **Inicio de sesión guiado** (2026-12-15, decisión de Carlos): si no hay sesión de Claude, el onboarding ofrece «Conecta tu cuenta de Claude». Office corre el `claude auth login` oficial del Claude Code que trae adentro. El navegador abre la página de Anthropic y Office espera hasta que exista la sesión, sin ver la contraseña. No hace falta instalar Claude Code aparte. Se apaga con `OFFICE_GUIDED_LOGIN=0` (en `product.js`); entonces solo explica cómo iniciar sesión. ⚠️ Antes de vender, hay que confirmar con Anthropic que una app de terceros puede lanzar este login (ver «Modelo de negocio»).
- **Shell de escritorio: Electron** *(propuesta)*. El SDK es Node, así que Electron lo corre directo en Linux, macOS y Windows. Tauri es más ligero, pero obligaría a empaquetar Node aparte.
- **Render: PixiJS** *(propuesta)* para la ciudad isométrica en pixel art.

Opciones descartadas: `claude -p` (no puede preguntar permisos), PTY (poca libertad visual; queda como pantalla de terminal opcional) y mods oficiales (no alcanzan para un juego aparte).

## Riesgos
- **Licencia y autenticación:** ver "Modelo de negocio". Es la decisión que define si se puede vender.
- **Paridad con la CLI:** todo lo que pide Claude Code (permisos, preguntas, plan mode, hooks) necesita su equivalente visual.
- **Alcance:** es un producto grande, así que se construye por fases.
- **Arte:** personajes, edificios y muebles en pixel art isométrico son mucho trabajo. Conviene un sistema modular de capas (cuerpo, ropa, pelo) y assets con licencia clara.
- **Costo para el usuario:** varios agentes trabajando a la vez consumen sus límites o su API.

## Fases (propuesta)
0. **Prueba de concepto de permisos** — ✅ *núcleo validado (2026-12-15), en [`poc-permisos/`](poc-permisos/README.md).* La tarjeta de permiso funciona de punta a punta, carga la misma configuración que la CLI, no pide login y las reglas `allow`/`deny` dan resultados idénticos a la CLI. Hallazgo: hace falta un diálogo de confianza de carpetas, como el de la CLI. Las tarjetas de `AskUserQuestion` y del plan mode se resolvieron en la fase 1.
1. **MVP jugable** — ✅ *hecho (2026-12-15), en [`app/`](app/README.md).* Incluye el onboarding con catálogo y editor de personajes, la ciudad, el edificio, la oficina, la alcaldía, el chat con tarjetas de permiso, preguntas y plan, la confianza de carpetas, los post-its que salen de las tareas del agente y el archivero con vista previa. La autoprueba pasó 9 de 9 pasos con entorno limpio. Falta probarlo en Windows y Linux.
2. **Ciudad** — ✅ *hecho (2026-12-15), en [`app/`](app/README.md).* Cada edificio tiene un director general y una sala de juntas con el tablero de todo el edificio. La junta general sale de la alcaldía y la del edificio, de su sala; los encargos llegan como post-its y los reportes regresan solos. También hay mensajeros que caminan, edificios de varios pisos y el historial del chat al retomar. La autoprueba pasó 13 de 13 pasos con una junta real.
3. **Constructor de ciudad y skins** — ✅ *hecho (2026-12-15), rama `fase-3`. La autoprueba pasó 15 de 15 pasos.* Un modo construcción estilo SimCity para trazar calles y colocar o mover edificios, parques y decoración, con un mapa que crece. Los mensajeros siguen las calles. Además, skins: estilos visuales intercambiables (Acogedor, Moderno suave, Clásico retro y Sticker), inspirados en referencias de Carlos pero con arte propio, y muebles con más detalle.
4. **Pizarra y pantalla** — ✅ *hecho (2026-12-15), PR #3. La autoprueba pasó 16 de 16 pasos.* La pizarra es un lienzo infinito con notas, texto, cajas, círculos, marcos, flechas, bocetos, imágenes, links y archivos. El agente del cuarto la lee y también escribe en ella. «Enviar al agente»: el agente repite lo que entendió y espera tu visto bueno. La pantalla trae navegador, visor (video, PDF, imágenes, texto y presentaciones en Markdown) y una terminal de solo lectura, y el agente puede mandar cosas a ella. Quedan fuera por ahora: notas de voz (requieren un servicio de transcripción), terminal interactiva, simuladores y producción de video.
5. **Editores y catálogos** — ✅ *hecho (2026-12-15), PR #4.* Ahora puedes editar cualquier personaje después de crearlo (nombre, peinados, lentes, barba, audífonos, corbata, gafete, «🎲 Al azar»). Hay 6 modelos de edificio (torre, oficinas bajas, casa, fábrica, cafetería y estudio) con color a elegir y editable, y más decoración: pino, arbusto, lago, farola, estatua y estacionamiento. El modo «🛋 Decorar» sirve para acomodar los muebles de cada cuarto y elegir el color de piso y muros. Por último, los paquetes de sprites en `~/.office/custom/skins/`: Office exporta la skin actual como plantilla PNG y el artista la repinta.
6. **Producto** — ✅ *hecho (2026-12-15), PR #5, versión 0.6.0. Prueba completa 16 de 16 y junta general con dos edificios OK.*
   - Los agentes libres salen a pasear a parques y plazas.
   - Botón 💡 de sugerencias que abre GitHub Issues.
   - Licencia: 14 días de prueba y pantalla para activar una clave con un proveedor intercambiable. Hoy no hay canal de venta.
   - Instaladores sin firmar: `.dmg`, `.exe` (NSIS), AppImage y `.deb`.
   - Falta decidir precio y canal, y la firma con certificados de Apple y Windows.

7. **Otros proveedores de IA** — 🟡 *hecho con agente simulado (2026-12-15), rama `fase-7-proveedores`, versión 0.7.0. Falta la prueba con cuentas reales.*
   - Cada agente elige con qué IA trabaja: **Claude** (como siempre), **ChatGPT** (con el agente Codex de OpenAI) o **Gemini** (con Gemini CLI de Google). Se elige al crear el agente o con ✏️ en su chat; el botón 🧠 abre «Proveedores de IA».
   - Se usa la **suscripción del usuario**, no llaves de API: Office corre el inicio de sesión oficial de cada agente y el navegador abre la página del proveedor. Office nunca ve la contraseña.
   - Los agentes de ChatGPT y Gemini no vienen dentro del instalador (serían unos 290 MB más). Office usa el que el usuario ya tenga o lo descarga a `~/.office/providers/` con versión fija y hash verificado.
   - Técnica: se habla con ellos por el **Agent Client Protocol (ACP)**, el mismo que usan los editores. Los permisos, modos y reglas son los de cada agente, tal cual; Office solo muestra la tarjeta. La pizarra, la pantalla y las juntas les llegan por un servidor MCP local.
   - Diferencias con Claude: no hay tarjeta de preguntas ni de plan (son herramientas de Claude Code), los modos son los que cada agente ofrece, y leen sus propios archivos de instrucciones (`AGENTS.md`, `GEMINI.md`); Office les pide leer también `CLAUDE.md`.
   - ⚠️ **Validar antes de vender:** igual que con Anthropic, revisar los términos de OpenAI y de Google para usar su inicio de sesión de suscripción desde una app de terceros.

> Reacomodo del 2026-12-15, decidido por Carlos: el constructor y las skins pasan a la fase 3, y lo demás se recorre una fase.

## Pendientes de Carlos
- [ ] Probar la fase 7 con cuentas reales: 🧠 → instalar Codex y Gemini CLI → «Conectar cuenta» → crear una oficina con cada uno y pedirle un archivo.
- [x] Referencia de la pizarra: Clonify Studio (ver Pizarra).
- [ ] Afinar el público objetivo.
- [x] Precio y canal de venta: se definen al terminar el proyecto.
- [x] GitHub: cuenta `kaayro` (la de siempre). Falta crear el repo remoto, con su permiso.
- [ ] Aprobar las fases y las propuestas técnicas (Electron + PixiJS).
- [ ] Decidir si se valida la licencia con Anthropic antes de la fase 1.
