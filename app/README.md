# Office · App (fase 1, MVP jugable)

App de escritorio (Electron + PixiJS + Claude Agent SDK). Es la ciudad isométrica en pixel art que maneja el Claude Code del usuario.

## Cómo correrla
```bash
npm install
npm start            # compila la interfaz y abre Office
npm run selftest     # autoprueba de punta a punta (ver abajo)
```
Variables opcionales:
- `OFFICE_HOME`: carpeta de datos del usuario. Por defecto es `~/.office`.
- `OFFICE_CLAUDE_PATH`: el ejecutable de Claude Code. Si no se pone, se usa el que trae el SDK.

## Qué hay en la fase 1
- **Onboarding:** bienvenida, nombre del asistente general, cuerpo (catálogo de 6 personajes y un editor de colores y peinado), presentación estilo RPG y construcción del primer edificio.
- **Ciudad:** vista isométrica con calles, árboles, la alcaldía y terrenos en venta. Se mueve arrastrando y se hace zoom con la rueda.
- **Edificio:** un piso con hasta 5 oficinas, "+ Rentar oficina" y la sala de juntas (bloqueada hasta la fase 2).
- **Oficina:** el agente en su escritorio, el tablero de post-its, el archivero y la pantalla (fase 3).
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

## Arquitectura
```
src/main/        proceso principal (Node)
  agentSession.js  sesión del SDK: settings de la CLI, herramientas de la CLI y entorno limpio
  agents.js        un agente por oficina; permisos, tareas → post-its
  store.js         ~/.office (ciudad, oficinas, sesiones, tareas)
  trust.js         confianza de carpetas (~/.claude.json, igual que la CLI)
  files.js         archivero (rutas siempre dentro de la carpeta de la oficina)
  selftest.js      autoprueba
src/preload.cjs  puente seguro hacia la ventana
src/renderer/    interfaz (se compila con esbuild a dist/)
  iso/             escenas isométricas en PixiJS (todo dibujado, sin imágenes)
  ui/              chat y tarjetas, formularios, tablero, archivero
```

## Hallazgos técnicos (2026-12-15)
1. **El SDK trae menos herramientas que la CLI interactiva.** Por defecto no incluye la lista de tareas, `AskUserQuestion` ni las herramientas del plan mode. Con `tools` explícito (más `ToolSearch`, porque varias se cargan diferidas) quedan igual que en la CLI. Está comprobado: las tres llegan por `canUseTool`.
2. **Variables de entorno heredadas:** si Office se abre desde una sesión de Claude Code, como la terminal de la app de escritorio, hereda variables que cambian las herramientas y hasta a dónde van las peticiones (`ANTHROPIC_BASE_URL`). `agentSession.js` las limpia.
3. **Sin login, comprobado con entorno limpio:** `apiKeySource: none`. Usa la sesión de Claude Code del llavero.

## Autoprueba
`OFFICE_SELFTEST=1` recorre la app real: onboarding, edificio, oficina, chat con tarjeta de permiso aprobada, tarjeta de pregunta, tablero, archivero con vista previa, ciudad y alcaldía. Con `OFFICE_SELFTEST_FOLDER` se fija la carpeta y con `OFFICE_SELFTEST_SHOTS` se guardan capturas.

Último resultado (entorno limpio, 2026-12-15): **9/9 pasos OK**. El archivo se creó tras aprobar la tarjeta, las 2 tareas del agente aparecieron como post-its y el `session_id` quedó guardado.

> La prueba usa agentes de verdad, así que consume un poco del uso de Claude de quien la corre.

## Pendiente
- Recargar el historial visual del chat al retomar una sesión.
- Probar en Windows y Linux, y crear los instaladores (fase 5).
- Varios pisos por edificio (más de 5 oficinas).
