# Seguridad

[English](SECURITY.md)

Workburg corre agentes de IA que pueden leer y modificar archivos en tu computadora, siempre bajo los permisos de cada agente (Claude Code, Codex o Gemini CLI). Por eso nos tomamos en serio cualquier hueco que permita saltarse esos permisos.

## Versiones con soporte

Mientras Workburg esté en beta, solo la versión más reciente recibe arreglos de seguridad.

| Versión | Soporte |
|---|---|
| La última publicada en [Releases](https://github.com/igitweb/workburg/releases/latest) | ✅ |
| Anteriores | ❌ |

## Cómo reportar una vulnerabilidad

**No abras un issue público.** Usa el reporte privado de GitHub:

1. Entra a la pestaña [Security](https://github.com/igitweb/workburg/security) del repositorio.
2. Da clic en **Report a vulnerability**.
3. Describe el problema, cómo reproducirlo, qué versión y sistema usas, y qué impacto crees que tiene.

Te contestaremos en un máximo de 7 días. Si el reporte se confirma, prepararemos el arreglo, publicaremos una versión nueva y te daremos crédito en las notas, si quieres.

## Qué nos interesa especialmente

- Que un agente pueda hacer algo que sus permisos le niegan, o sin que aparezca la tarjeta de permiso.
- Que una página, un archivo o el contenido de una pizarra hagan que Workburg ejecute código o acciones sin que tú lo apruebes.
- Fugas de credenciales, tokens o archivos fuera de las carpetas que autorizaste.
- Problemas en los instaladores o en la descarga de los agentes de otros proveedores (hashes, rutas).

## Qué no es una vulnerabilidad de Workburg

- Fallas de Claude Code, Codex o Gemini CLI en sí: repórtalas a Anthropic, OpenAI o Google.
- Acciones que tú aprobaste en una tarjeta de permiso o con reglas `allow` de tu configuración.
- Los avisos de «aplicación sin firmar» en macOS y Windows: ya lo sabemos y está en la hoja de ruta.
