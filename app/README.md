# Workburg by igitweb · Guía de desarrollo

App de escritorio (Electron + PixiJS + Claude Agent SDK). Es la ciudad isométrica en pixel art que maneja el Claude Code del usuario.

## Cómo correrla
```bash
npm install
npm start            # compila la interfaz y abre Workburg
npm run selftest     # autoprueba de punta a punta (ver abajo)
```
Variables opcionales:
- `OFFICE_HOME`: carpeta de datos del usuario. Por defecto es `~/.office`.
- `OFFICE_CLAUDE_PATH`: el ejecutable de Claude Code. Si no se pone, se usa el que trae el SDK.

## Qué hay en la fase 1
- **Onboarding:** bienvenida, nombre del asistente general, cuerpo (catálogo de 6 personajes y un editor de colores y peinado), presentación estilo RPG y construcción del primer edificio.
- **Ciudad:** vista isométrica con calles, árboles, la alcaldía y terrenos en venta. Se mueve arrastrando y se hace zoom con la rueda.
- **Edificio:** un piso con hasta 5 oficinas, "+ Rentar oficina" y la sala de juntas (bloqueada hasta la fase 2).
- **Oficina:** el agente en su escritorio, el tablero de post-its, el archivero, la pizarra y la pantalla.
- **Alcaldía:** el asistente general (trabaja desde tu carpeta personal) y un tablero con las tareas de toda la ciudad.
- **Chat con tarjetas, igual que Claude Code:**
  - Permisos: Permitir, Permitir y no volver a preguntar, y Negar con comentario.
  - Preguntas del agente (`AskUserQuestion`).
  - Aprobación del plan (`ExitPlanMode`).
  - Modos de permiso.
  - Detener y Nueva conversación.
- **Confianza de carpetas:** el mismo diálogo que la CLI. Lo que se acepta se guarda en la configuración de Claude Code.
- **Post-its:** salen solos de la lista de tareas del agente (`TaskCreate`/`TaskUpdate`). También se pueden agregar a mano y moverlos de columna con un clic.
- **Archivero:** la carpeta tal cual está en disco, con vista previa estilo folder para texto e imágenes, y "Abrir con su aplicación".
- **Globos sobre los personajes y edificios:** `!` cuando hay un permiso pendiente y `…` cuando el agente está trabajando.
- **Personalización aparte:** los datos viven en `~/.office/city.json` y el tema en `~/.office/custom/theme.css`. Una actualización no los toca.
- **Conversaciones que se retoman:** el `session_id` de cada agente se guarda y se retoma al volver. Por ahora el historial visual no se recarga.

## Qué agrega la fase 2
- **Director general por edificio:** se elige su nombre y cuerpo al construir. Trabaja desde la carpeta del edificio. Los edificios de la fase 1 reciben uno automáticamente.
- **Sala de juntas:** está en el piso 1 de cada edificio. Su tablero reúne los post-its del director y de todas las oficinas, con el color y el nombre de cada oficina. También tiene pizarra y pantalla.
- **Juntas:**
  - En la alcaldía, «Convocar junta general»: el asistente reparte el objetivo entre los edificios y sus oficinas.
  - En la sala de juntas, «Convocar junta»: el director lo reparte entre las oficinas de su edificio.
  - Cómo funciona: el asistente y los directores tienen dos herramientas propias de Workburg, `list_team` y `assign_task`. Cada asignación pide permiso con su tarjeta, igual que cualquier herramienta. Al aprobarla, aparece un post-it «junta · de X» en la oficina y su agente arranca.
  - Al terminar, su reporte regresa solo a quien le encargó la tarea. Un director reporta a la alcaldía solo cuando ya le reportaron todas sus oficinas.
- **Mensajeros:** un personaje camina con cada encargo y cada reporte. En la ciudad va de la alcaldía al edificio; dentro de un edificio, de la sala de juntas a la oficina.
- **Pisos:** 5 oficinas por piso. El edificio crece y se navega con ▲▼.
- **Historial:** al reabrir Workburg, el chat de cada agente vuelve a mostrar la conversación guardada (`getSessionMessages` del SDK).

## Qué agrega la fase 3
- **Modo construcción, estilo SimCity** (botón «🏗 Construir» en la ciudad):
  - **Calles:** se trazan arrastrando y se conectan solas, con sus banquetas y líneas.
  - **Edificios:** van en cualquier terreno libre junto a una calle. En modo construcción, los terrenos posibles se marcan con un letrero.
  - **Decoración:** árbol, parque, flores, plaza, fuente y banca.
  - **Mover:** cambia de lugar un edificio o la alcaldía.
  - **Demoler:** quita calles y decoración. Un edificio se quita de la ciudad (queda guardado en `city.archived`) sin tocar su carpeta.
  - Clic izquierdo construye; clic derecho y arrastrar mueve la cámara. El cursor marca en verde o rojo si se puede construir ahí.
  - El mapa crece con lo que construyes.
  - Las ciudades de las fases 1 y 2 se convierten solas, con sus mismas calles y árboles.
- **Pixel art de verdad:** la escena se dibuja a baja resolución (1 pixel de arte = 2 unidades) y se agranda sin suavizado. Así salen bordes escalonados y pixeles cuadrados en cualquier zoom; el zoom va en pasos de 0.5×. Los textos y las burbujas van en una capa aparte en alta resolución, para que se lean bien.
- **Cámara:** la rueda del mouse o pellizcar en el touchpad hace zoom. Presionar la rueda y arrastrar, o deslizar dos dedos en el touchpad, mueve el escenario. En modo construcción, el clic derecho también mueve.
- **Mensajeros por las calles:** caminan por la ruta más corta sobre las calles que trazaste.
- **Skins** (selector 🎨 arriba a la derecha; se guarda en `city.json`):

  | Skin | Rasgos |
  |---|---|
  | Acogedor | madera cálida, acentos turquesa, contorno café, muros con duelas verticales y moldura gruesa |
  | Moderno suave | sin contornos, sombras suaves, luz cálida, panel oscuro en la pared, ventana con luz en el piso |
  | Clásico retro | colores claros, contorno fino, franja turquesa en la pared |
  | Sticker | cuartos y ciudad recortados con borde blanco, tonos oscuros modernos |

  Se inspiran en referencias visuales del género, pero el arte es propio y está dibujado por código; no se calcó nada.
- **Cuartos con muebles:** piso de duelas o tablones con borde de losa, muros con moldura, tapete, plantas, librero, escritorio con monitor, sillas, lámpara, cuadros, repisa y ventana. La sala de juntas tiene mesa con sillas.

## Qué agrega la fase 4
- **Pizarra** (en cada oficina, sala de juntas y la alcaldía; clic en la pizarra):
  - **Lienzo infinito.** Herramientas: notas, texto, cajas, círculos, marcos para agrupar, flechas que conectan elementos, boceto a mano alzada, imágenes, links y archivos de la carpeta.
  - **Imágenes:** se arrastran, se pegan del portapapeles o se eligen de la carpeta. Lo que pegas como texto se vuelve nota, y una URL se vuelve link.
  - **Edición:** mover (un marco carga lo que tiene dentro), cambiar tamaño, colores, doble clic para escribir, Supr para borrar, ⌘Z / ⇧⌘Z, atajos de teclado y «Ver todo».
  - **Cámara:** igual que la ciudad. Rueda o pellizco para zoom; dos dedos o arrastrar el fondo para moverse.
  - **Abrir:** doble clic en un link o archivo lo abre en la pantalla.
  - **Dónde se guarda:** `~/.office/boards/<cuarto>.json`. Las imágenes pegadas se copian a `~/.office/boards/<cuarto>/`; las de la carpeta solo se referencian.
- **Los agentes y la pizarra** (herramientas propias de Workburg; no piden permiso porque solo tocan Workburg):
  - `read_whiteboard`: el agente recibe qué hay, qué contiene cada marco y qué conecta cada flecha, más las imágenes.
  - `add_to_whiteboard`: el agente agrega notas y flechas, que salen marcadas con su nombre.
  - **«📨 Enviar a…»:** le mandas la pizarra con tu pedido. El agente repite lo que entendió y espera tu visto bueno antes de trabajar.
- **Pantalla** (clic en la pantalla del cuarto):
  - **Navegador** (un `<webview>` aislado, sin Node). Para ver el sitio que levanta el agente.
  - **Visor:** video, audio, PDF, imágenes, texto y presentaciones en Markdown (diapositivas separadas por `---`, con flechas del teclado).
  - **Terminal de solo lectura:** los comandos que corrió el agente y su salida.
  - **`show_on_screen`:** el agente manda una URL o un archivo de su carpeta a la pantalla. Si estás en ese cuarto se abre sola; si no, te avisa.
- **Chat:** las respuestas de los agentes ahora se ven con formato (negritas, listas, títulos, código), en lugar de Markdown crudo.
- **Archivos de la carpeta:** se sirven con el protocolo `office-asset://`, siempre dentro de la carpeta del cuarto.

## Qué agrega la fase 5
- **Editor de personajes:** el botón ✏️ del chat edita el nombre y el aspecto de cualquier agente (director, alcalde u oficina) después de crearlo. Hay peinados nuevos (rizado, coleta y mohicano), lentes (redondos o de sol), barba o bigote, audífonos, corbata, gafete, color de zapatos y «🎲 Al azar». Si cambias el nombre, el agente se entera en su siguiente mensaje.
- **Catálogo de construcciones:** 6 modelos (torre, oficinas bajas, casa, fábrica con humo, cafetería con toldo y estudio de vidrio) y color al crear el edificio. Se cambian después con «✏️ Edificio» dentro del edificio.
- **Más decoración** en el modo construcción: pino, arbusto, lago, farola, estatua y estacionamiento.
- **Modo «🛋 Decorar»** (en oficinas, salas de juntas y la alcaldía):
  - Pon muebles del catálogo: planta, planta grande, silla, sofá, librero, lámpara, tapete, tele y escritorio.
  - Arrastra un mueble para moverlo; Supr o 🗑 lo quita.
  - Elige el color del piso y de los muros (× regresa al de la skin), o vuelve todo a como venía.
  - Se guarda por cuarto en `city.json` (`rooms`). El escritorio del agente, el archivero, el tablero, la pizarra y la pantalla no se mueven.
- **Paquetes de sprites** (🎨 → «📦 Paquetes de sprites…»):
  - «Exportar plantilla» dibuja la skin actual a `~/.office/custom/skins/<nombre>/`: un PNG por pieza (6 edificios, la alcaldía, 12 decoraciones y 9 muebles), más `skin.json` y un `LEEME.txt`.
  - Cada pixel del PNG es un pixel de arte; `anchor` marca el pixel que toca el piso.
  - Cada paquete se apoya en una skin base: lo que no traiga se sigue dibujando con código.
  - Los paquetes instalados aparecen en el selector 🎨.

## Qué agrega la fase 6
- **Nombre:** «Workburg by igitweb» en el logo, la ventana y el instalador. Antes se llamaba «Office by igitweb». Por compatibilidad conservan el nombre viejo la carpeta de datos `~/.office`, el `appId` (`com.igitweb.office`), las variables `OFFICE_*` y el servidor MCP `office`: no los cambies, o las ciudades y los permisos ya guardados se pierden.
- **Parques con vida:**
  - Los agentes sin trabajo salen por las calles al parque, la plaza, la fuente, el lago, la banca, la estatua o las flores más cercanos.
  - Pasean un rato y regresan. Si les llega trabajo o un permiso por contestar, regresan corriendo (❗).
  - Máximo 5 agentes fuera a la vez, repartidos entre los parques cercanos.
- **💡 Sugerencias:**
  - El usuario escribe una idea, un error u otra cosa y ve exactamente lo que se enviará.
  - Workburg abre GitHub con el issue ya llenado y el usuario lo publica con su cuenta.
  - Solo va lo que escribió, más la versión y el sistema operativo si deja la casilla marcada.
  - El repo de destino se configura en `src/main/product.js` (`igitweb/workburg`).
- **Licencia:** desde la versión open source no hay periodo de prueba ni claves; Workburg es gratis y su código es Apache 2.0.
- **🔌 Conecta tu cuenta de Claude** (`src/main/claudeCli.js`, `ui/claudeLogin.js`):
  - Al empezar el onboarding, Workburg revisa si hay sesión con `claude auth status`. Si ya la hay, el paso ni aparece.
  - Si no, un botón corre `claude auth login`: se abre la página de Anthropic y Workburg espera solo hasta que se inicia sesión.
  - Hay una caja por si la página da un código; los avisos de Claude Code salen en español.
  - También sirve una cuenta de Anthropic Console (API), y hay un enlace para crear cuenta.
  - Si una ciudad existente pierde la sesión, aparece la misma pantalla al abrir, con «Lo hago después».
  - Usa el Claude Code que Workburg trae adentro: no hay que instalar nada más.
  - ⚠️ Interruptor `guidedLogin` en `product.js` (`OFFICE_GUIDED_LOGIN=0`): falta confirmar con Anthropic que una app de terceros puede lanzar este login.
- **Instaladores** (electron-builder):
  - `npm run dist:mac`, `dist:win` y `dist:linux` generan `.dmg`, instalador `.exe` (NSIS) y AppImage en `app/release/`. El `.deb` está apagado hasta tener un correo de mantenedor.
  - En Windows se instala en la carpeta por defecto del usuario, sin pedir administrador ni dejar elegir otra carpeta (2026-12-15). Elegir `D:\Program Files` provocó errores en las primeras pruebas.
  - Antes de guardar cada instalador, Actions abre la app empacada una vez (`OFFICE_SELFTEST=smoke`). Comprueba que carga, que muestra el onboarding, que corre su Claude Code y que se cierra sola. Si algo falla, termina con código 1 y el instalador no se guarda.
  - El flujo `.github/workflows/installers.yml` los construye en los 3 sistemas: a mano desde Actions, o al subir un tag `v*`.
  - El binario de Claude Code del SDK va fuera de `app.asar`, porque si no, no se puede ejecutar.
  - Por ahora van **sin firmar**: macOS y Windows muestran advertencias al instalar. Cada instalador pesa unos 290 MB, por ese binario.
  - El ícono pixel art sale de `npm run icon`.

## Idiomas
La interfaz habla español e inglés (2026-12-17). Usa el idioma del sistema; se cambia con 🌐 en la barra de arriba o en la bienvenida, y se guarda en `~/.office/preferences.json`. `OFFICE_LANG=en` lo fuerza.
- `src/locales/index.js`: `translate()`. La clave es el texto en español tal cual (estilo gettext) y las variables van entre llaves: `t('Piso {n}', { n })`.
- `src/locales/en/*.js`: el diccionario en inglés, partido por área.
- `src/renderer/i18n.js` (`t`, `languageSelect`) y `src/main/i18n.js` (`t`, `currentLanguage`, `setLanguage`). El preload lee el idioma de forma síncrona antes de que la página arme sus textos; cambiarlo recarga la ventana. En main, `t()` se llama donde nace el texto, nunca al nivel superior del módulo.
- No se traducen los textos para el modelo (prompts, herramientas MCP, encargos de junta) ni los valores guardados que sirven de identificador. Las autopruebas corren en español salvo que se ponga `OFFICE_LANG`; `product` cambia a inglés y regresa.

## Modelo de Claude
El chat de cada agente de Claude trae un selector de modelo (2026-12-23). La lista la da Claude Code según la cuenta (`supportedModels()`), sin mandar mensajes ni gastar uso. El cambio aplica en la conversación abierta y se guarda en el agente (`agent.model`). «Usar en todos» lo guarda en `settings.defaultModel` y borra la elección de cada agente. Sin elegir nada, manda la configuración de Claude Code. `OFFICE_SELFTEST=model` lo prueba con un agente real (gasta un poco de uso).

## Ajustes de la computadora (⚙️)
Se guardan en `~/.office/preferences.json` (`preferences.js`), no en la ciudad.
- **No dormir:** `keepAwake.js` usa `powerSaveBlocker` de Electron. «Trabajando» va desde que se manda un mensaje hasta que llega el resultado (`AgentManager.setWorking`).
- **Remote Control:** usa `enableRemoteControl` del Agent SDK, que existe pero no está documentado: revísalo al actualizar el SDK. Abre la conversación de cada agente de Claude, una por una, y salta las carpetas que no son de confianza. Solo aparece con cuenta de Claude (`authStatus().claudeAccount`).
- `OFFICE_SELFTEST=settings` lo prueba; con `OFFICE_SELFTEST_REMOTE=1` conecta de verdad con la cuenta de esta computadora.

## Claude Code al día
`claudeUpdates.js` revisa npm 20 segundos después de abrir y luego cada 6 horas (solo empaquetada). Baja `@anthropic-ai/claude-agent-sdk-<sistema>-<arquitectura>`, el mismo paquete que trae Workburg, a `~/.office/claude-code/<versión>`.
- Antes de usarla compara su SHA-512, corre `--version` y abre con el SDK una sesión sin mensajes. `current.json` se escribe solo si todo pasa; si no, se queda la que estaba. Una versión que falla la prueba se anota en `claudeRejected` y no se vuelve a bajar, salvo con «Buscar ahora».
- `claudeBinary.js` decide cuál se usa: la descargada, si es más nueva que la incluida, está completa y es de la misma serie del SDK (0.3.x). **Si Anthropic pasa a otra serie, hace falta subir el SDK y publicar otro Workburg.** Lo mismo para funciones nuevas del SDK: esto solo actualiza el programa.
- Las conversaciones abiertas siguen con la suya. Las versiones que nadie usa se borran.
- `OFFICE_SELFTEST=claude-update` con `OFFICE_CLAUDE_REGISTRY=https://registry.npmjs.org` lo prueba de verdad; con `OFFICE_SELFTEST_EXPECT=keep` y un registro local que sirva un paquete malo, comprueba que no se use.

## Actualizaciones y cómo publicar una versión
`src/main/updates.js` (electron-updater) revisa las Releases 8 segundos después de abrir y luego cada 4 horas. Nada se descarga sin que el usuario dé clic, y si hay agentes trabajando pregunta antes de reiniciar. En Mac solo abre la página de descarga, porque la app no está firmada.

Las versiones se publican en las Releases de `igitweb/workburg`. ⚠️ No archivar ni renombrar ese repo mientras haya copias instaladas que se actualicen de ahí. Para mudarlo: `build.publish` en `package.json` y `releasesRepo` en `product.js`, publicando una última versión en el repo anterior. Las versiones 0.6.x quedaron en `kaayro/office-feedback`, y `update-test.yml` usa una de ellas: tampoco lo borres.

1. Sube `version` en `package.json` y pasa lo de «Unreleased» de `CHANGELOG.md` a su sección `## [x.y.z] - fecha`. Esas notas son las que Workburg muestra.
2. Sube el tag `vx.y.z`: Actions arma los instaladores y una Release en borrador.
3. Publica la Release como versión normal («Latest»); si la marcas como «pre-release», nadie recibe el aviso. Inclúyela con **todos** los archivos, incluidos `latest.yml`, `latest-linux.yml`, `latest-mac.yml` y los `.blockmap`, con sus nombres intactos. Sin los `latest*.yml` nadie recibe el aviso.

`OFFICE_SELFTEST=update` con `OFFICE_UPDATE_URL` prueba el botón contra una carpeta servida por HTTP. El flujo `update-test.yml` instala una versión vieja en Windows y Linux y comprueba que se actualice de verdad.

## Arquitectura
```
src/main/        proceso principal (Node)
  agentSession.js  sesión del SDK: settings de la CLI, herramientas de la CLI y entorno limpio
  agents.js        un agente por oficina, director y alcaldía; permisos, tareas → post-its, juntas (list_team / assign_task) e historial
  store.js         ~/.office (ciudad, oficinas, sesiones, tareas)
  boards.js        pizarras: guardado, imágenes y lo que leen los agentes
  cityMap.js       mapa editable: calles, decoración, terrenos, mover y quitar (también lo usa la ventana)
  trust.js         confianza de carpetas (~/.claude.json, igual que la CLI)
  files.js         archivero (rutas siempre dentro de la carpeta de la oficina)
  selftest.js      autoprueba
src/preload.cjs  puente seguro hacia la ventana
src/renderer/    interfaz (se compila con esbuild a dist/)
  iso/             escenas isométricas en PixiJS (todo dibujado, sin imágenes)
    skins.js         las 4 skins: paleta, contornos, sombreado, texturas y luz
    furniture.js     cuartos (piso, muros, moldura) y muebles en la skin activa
  ui/              chat y tarjetas, formularios, tablero, archivero, modo construcción (builder.js),
                   pizarra (whiteboard.js) y pantalla (screen.js)
```

## Hallazgos técnicos (2026-12-15)
1. **El SDK trae menos herramientas que la CLI interactiva.** Por defecto no incluye la lista de tareas, `AskUserQuestion` ni las herramientas del plan mode. Con `tools` explícito (más `ToolSearch`, porque varias se cargan diferidas) quedan igual que en la CLI. Está comprobado: las tres llegan por `canUseTool`.
2. **Variables de entorno heredadas:** si Workburg se abre desde una sesión de Claude Code, como la terminal de la app de escritorio, hereda variables que cambian las herramientas y hasta a dónde van las peticiones (`ANTHROPIC_BASE_URL`). `agentSession.js` las limpia.
3. **Sin login, comprobado con entorno limpio:** `apiKeySource: none`. Usa la sesión de Claude Code del llavero.

## Autoprueba
`OFFICE_SELFTEST=1` recorre la app real: onboarding, edificio, oficina, chat con tarjeta de permiso aprobada, tarjeta de pregunta, tablero, archivero con vista previa, ciudad y alcaldía. Con `OFFICE_SELFTEST_FOLDER` se fija la carpeta y con `OFFICE_SELFTEST_SHOTS` se guardan capturas.

Desde la fase 2 también recorre la sala de juntas y una junta real del edificio: el director asigna, se aprueba la tarjeta, el mensajero camina, la oficina crea `junta.txt` y el reporte regresa. Además revisa el historial al retomar y el segundo piso.

Desde la fase 3 también usa el modo construcción: traza calles, pone una fuente, construye un edificio en un terreno elegido con el formulario real y lo mueve. Además cambia las 4 skins y revisa que se guarden. `OFFICE_SELFTEST=scenes` toma capturas de una ciudad existente en cada skin, sin usar agentes.

Desde la fase 4, la autoprueba también llena una pizarra y se la manda a un agente real. Comprueba que el agente repita lo que entendió sin empezar a trabajar, que luego escriba una nota en la pizarra y que mande una presentación a la pantalla. `OFFICE_SELFTEST=boards` prueba la pizarra y la pantalla sin agentes: deshacer, guardar, diapositivas, imagen, navegador y terminal.

`OFFICE_SELFTEST=product` (fase 6, sin agentes) manda a los agentes al parque y llena una sugerencia. Resultado (2026-12-16, rama open source): 5 agentes descansando en el parque y la URL del issue correcta. `OFFICE_SELFTEST=ping` le manda un mensaje corto al alcalde. Se corrió desde la app empacada (`release/mac-arm64`) y contestó «pong»: el `.app` sí arranca Claude Code.

`OFFICE_SELFTEST=catalog` (fase 5, sin agentes) pone los 6 modelos de edificio y la decoración nueva, y edita personajes con accesorios. También decora una oficina (sofá, planta, tele, librero movido, piso y muros) y exporta una plantilla de sprites. Luego repinta una pieza y carga el paquete. Resultado (2026-12-15): 6 modelos, 8 muebles y colores guardados, y 28 piezas exportadas y cargadas.

`OFFICE_SELFTEST=login` prueba el inicio de sesión con una carpeta de configuración vacía (`CLAUDE_CONFIG_DIR`) y `BROWSER=/usr/bin/true`, así que nunca toca la sesión ni el navegador reales. Resultado (2026-12-15): aparece la pantalla, sale el enlace de Anthropic, un código incompleto muestra el aviso en español y «Cancelar» regresa. Con `OFFICE_SELFTEST_SIGNED_IN=1` y la sesión real, el paso no aparece.

`OFFICE_SELFTEST=providers` (fase 7) prueba un agente que no es Claude, de punta a punta, sin cuentas ni red. Usa un agente ACP simulado (`test/fakeAcpAgent.mjs`) que se comporta en el cable como Codex o Gemini CLI. Se corre con `OFFICE_FAKE_PROVIDER=$PWD/test/fakeAcpAgent.mjs` y carpetas vacías en `OFFICE_HOME`, `OFFICE_FAKE_HOME`, `OFFICE_SELFTEST_FOLDER` y `CLAUDE_CONFIG_DIR`. Resultado (2026-12-15), 9 de 9 pasos: conectar la cuenta desde «Proveedores de IA», onboarding sin Claude, tarjeta de permiso (permitir y negar), la pizarra de Workburg usada sin tarjeta, el plan convertido en post-its, los modos propios del agente, conversación retomada tras cerrar, tarjeta «Falta conectar tu cuenta» y cambio de un agente a Claude. Aparte se comprobó con los agentes reales (Codex ACP 0.16.0 y Gemini CLI 0.74.0) la descarga con hash verificado, el arranque y que contestan «sin sesión»; **no** se probó el inicio de sesión ni una conversación real, porque requieren cuentas reales de cada proveedor. `OFFICE_SELFTEST=ping` con un agente de Claude siguió contestando «pong».

Los proveedores viven en `src/main/providers.js` (registro, instalación), `acpSession.js` (sesión ACP con la misma interfaz que `agentSession.js`) y `mcpBridge.js` (las herramientas de Workburg por HTTP local). Variables: `OFFICE_CODEX_ACP_PATH` y `OFFICE_GEMINI_PATH` apuntan a un agente ya instalado.

`OFFICE_SELFTEST=general` corre una junta general desde la alcaldía con dos edificios (IGITWEB y Taller). Cada oficina tiene que crear su archivo. Resultado (2026-12-15): `general-a.txt` = «uno» y `general-b.txt` = «dos», con los mensajeros en la ciudad y el resumen de la alcaldesa con los dos reportes.

Último resultado de la prueba completa (fase 6, versión 0.6.0, entorno limpio, 2026-12-15): **16/16 pasos OK**. `junta.txt` se creó con «hecho por la junta», el post-it de la junta quedó en Hecho y el historial se recuperó.

> La prueba usa agentes de verdad, así que consume un poco del uso de Claude de quien la corre.

## Pendiente
- Probar los instaladores de Windows y Linux (el flujo de Actions los construye, pero no se han instalado en esas máquinas).
- Firmar y notarizar: cuenta de Apple Developer, y certificado de Windows (SignPath Foundation lo da gratis a proyectos open source).
- Dibujar a mano los primeros paquetes de sprites oficiales (la plantilla ya existe), para subir el detalle de Acogedor y Moderno suave.
- Paquetes de sprites para personajes y para las paredes y pisos de los cuartos (hoy cubren edificios, alcaldía, decoración y muebles).
- Juntas sin aprobar cada asignación: hoy cada `assign_task` pide permiso, salvo que se elija «Permitir y no volver a preguntar».
