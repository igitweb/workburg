# Cambios

Todos los cambios importantes de Office by igitweb. El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y las versiones, [SemVer](https://semver.org/lang/es/). Mientras la versión empiece con 0, cualquier versión menor puede traer cambios grandes.

## [Sin publicar]

### Cambios
- **Office ahora es gratis y de código abierto** (Apache 2.0 para el código y CC BY 4.0 para el arte).
- Se quitaron el periodo de prueba de 14 días y la pantalla de licencia.
- El botón 💡 de sugerencias manda los issues a este repositorio.

### Nuevo
- **Otros proveedores de IA:** cada agente puede trabajar con Claude, ChatGPT (agente Codex) o Gemini (Gemini CLI), con la suscripción del usuario, por el Agent Client Protocol (ACP). Falta probarlo con cuentas reales.
- Archivos de comunidad: guía para contribuir, código de conducta, política de seguridad y plantillas de issues y PRs.
- Las pruebas de Actions corren también en cada pull request.

## [0.6.2] - 2026-12-15

### Arreglado
- Windows: se instala en la carpeta del usuario, sin pedir administrador ni dejar elegir carpeta. Corrige los errores «Error abriendo archivo para escribir» y «No se puede cerrar Office by igitweb» de la 0.6.0.

### Nuevo
- Instalador AppImage para Linux.
- Antes de publicar cada instalador, Actions abre la app empacada y comprueba que arranca, que corre su Claude Code y que se cierra sola.

## [0.6.0] - 2026-12-15

Primera beta con instaladores.

### Nuevo
- Los agentes libres salen a pasear a parques y plazas, y regresan corriendo cuando tienen trabajo.
- Botón 💡 de sugerencias que abre un issue de GitHub ya llenado.
- «Conecta tu cuenta de Claude»: si no hay sesión, Office corre el inicio de sesión oficial de Claude Code.
- Instaladores sin firmar para macOS y Windows.
- Editores de personajes y edificios, modo decorar, 6 modelos de edificio y paquetes de sprites.
- Pizarra infinita que el agente lee y escribe, y pantalla con navegador, visor y terminal.
- Constructor de ciudad, cuatro skins, juntas con mensajeros y edificios de varios pisos.
- Tarjetas de permiso, preguntas y plan con las mismas reglas que Claude Code.

[Sin publicar]: https://github.com/kaayro/office/compare/v0.6.2...HEAD
[0.6.2]: https://github.com/kaayro/office/compare/v0.6.0...v0.6.2
[0.6.0]: https://github.com/kaayro/office/releases/tag/v0.6.0
