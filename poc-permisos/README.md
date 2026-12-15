# Office · Fase 0: prueba de concepto de permisos

App mínima en Electron con el Claude Agent SDK. Sirve para comprobar que los permisos se comportan igual que en Claude Code antes de construir la ciudad.

## Cómo correrla
```bash
npm install
npm start          # abre la ventana; el agente trabaja en ./sandbox
npm run check      # prueba sin ventana: pide escribir un archivo y aprueba (o "npm run check -- deny")
OFFICE_SELFTEST=allow npx electron .   # prueba de punta a punta con la ventana real (allow|deny)
```
Variables opcionales:
- `OFFICE_CWD`: la carpeta donde trabaja el agente.
- `OFFICE_CLAUDE_PATH`: el ejecutable de Claude Code del usuario. Si no se pone, se usa el que trae el SDK.

## Qué hace
- `src/agentSession.js` abre la sesión del SDK con entrada en streaming (un chat de varios turnos). Usa `settingSources: ['user','project','local']`, el preset de system prompt `claude_code` y `permissionMode: 'default'`.
- `canUseTool` manda cada solicitud de permiso a la ventana. Ahí se responde **Permitir**, **Permitir y no volver a preguntar** (aplica las `suggestions` que propone Claude Code, igual que la CLI) o **Negar**.
- Selector de modo (`default`, `acceptEdits`, `plan`, `auto`, `dontAsk`), botón Detener, Nueva sesión y elegir carpeta.

## Resultados (2026-12-15)
| Prueba | Resultado |
|---|---|
| Sin login propio | ✅ El SDK usa la sesión de Claude Code que ya existe en la Mac (llavero). Office no pidió credenciales |
| Carga la misma config que la CLI | ✅ Leyó los `CLAUDE.md` de las carpetas padre (el agente firmó como "Null") |
| Permiso aprobado (sin ventana y con ventana) | ✅ La solicitud llegó al host, se aprobó y se creó el archivo |
| Permiso negado | ✅ No se creó el archivo, el agente recibió el rechazo y aparece en `permission_denials` |
| Regla `deny: ["Write"]` en el proyecto | ✅ Se respeta sin preguntar. Igual que en la CLI, el modelo puede intentar otra herramienta (Bash), que sí pasa por la tarjeta |
| Regla `allow` en el proyecto, carpeta sin confianza | ✅ Paridad: **la CLI y el SDK la ignoran por igual** hasta que la carpeta se marca como confiable. La CLI lo avisa: *"this workspace has not been trusted"* |
| `allow: ["Write"]`, carpeta de confianza | ✅ Paridad: ni la CLI ni el SDK preguntan y el archivo se crea (0 solicitudes al host) |
| `allow: ["Edit"]`, carpeta de confianza | ✅ Paridad: esa regla no cubre `Write`, así que los dos lo piden (la CLI `-p` lo niega y el SDK manda la tarjeta) |
| Sin reglas (control) | ✅ Pide permiso, como se espera |

> `sandbox/` quedó marcada como confiable en `~/.claude.json` (`projects[...].hasTrustDialogAccepted: true`) el 2026-12-15, con la aprobación de Carlos. El respaldo previo quedó en el scratchpad de la sesión, que es temporal.

### Hallazgos para el diseño
1. **Confianza de carpetas:** Office necesita su propio diálogo de "¿confías en esta carpeta?", como la CLI. Mientras no se acepte, las reglas `allow` del proyecto no aplican. Esto se guarda en la configuración de Claude Code del usuario (`hasTrustDialogAccepted`).
2. **Modo inicial:** si no se pasa `permissionMode`, el SDK arranca como `claude -p` (`defaultMode` de los settings o `auto`). Para que pregunte como la CLI interactiva hay que pasar `'default'`, o respetar el `defaultMode` del usuario si lo tiene.
3. **Binario:** el SDK trae su propio Claude Code (`@anthropic-ai/claude-agent-sdk-darwin-arm64`), así que funciona aunque el usuario no tenga `claude` en la terminal. En esta Mac solo existe el de la app de escritorio y la sesión se compartió sin problema.

## Pendiente para cerrar la fase 0
- [x] Marcar `sandbox/` como confiable y repetir la prueba de la regla `allow`. Paridad confirmada.
- [ ] `AskUserQuestion` y `ExitPlanMode` en la UI (llegan por `canUseTool` y necesitan su propia tarjeta).
- [ ] Probar en Windows y Linux.

> **Nota (fase 1):** estas pruebas corrieron desde una sesión de Claude Code y heredaron sus variables de entorno. En la fase 1 se repitieron con entorno limpio y los resultados se mantienen: no pide login y respeta los permisos. Además se descubrió que el SDK trae menos herramientas que la CLI. Detalles en [`../app/README.md`](../app/README.md).
