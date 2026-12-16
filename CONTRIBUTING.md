# Cómo contribuir a Office by igitweb

¡Gracias por querer ayudar! Office es un proyecto joven y cualquier aporte cuenta: código, arte, traducciones, pruebas en tu sistema o reportes de errores.

Al participar aceptas el [código de conducta](CODE_OF_CONDUCT.md).

## Formas de ayudar

- **Reportar un error o proponer una idea:** abre un [issue](https://github.com/kaayro/office/issues/new/choose) o usa el botón 💡 de la app.
- **Preguntar o mostrar tu ciudad:** usa [Discussions](https://github.com/kaayro/office/discussions).
- **Código:** busca issues con [`good first issue`](https://github.com/kaayro/office/labels/good%20first%20issue) o [`help wanted`](https://github.com/kaayro/office/labels/help%20wanted). Si quieres trabajar algo grande, coméntalo antes en un issue para ponernos de acuerdo.
- **Arte:** paquetes de sprites para la ciudad (ver «Paquetes de sprites» abajo).
- **Traducciones:** la interfaz está en español. Si quieres llevarla a otro idioma, abre un issue y armamos juntos el sistema de traducción.
- **Probar en Windows y Linux:** es donde menos se ha probado. Cuéntanos qué tal funciona en tu máquina.

## Preparar el proyecto

```bash
git clone https://github.com/kaayro/office.git
cd office/app
npm install
npm start          # compila la interfaz y abre Office
```

Requisitos: Node.js 22 o más reciente y una cuenta de Claude para hablar con los agentes. La guía técnica (arquitectura, variables y autopruebas) está en [`app/README.md`](app/README.md).

> Para no mezclar tu ciudad de pruebas con la de verdad, arranca con otra carpeta de datos: `OFFICE_HOME=/tmp/office-pruebas npm start`.

## Autopruebas

Office trae autopruebas que abren la app real y la recorren sola. Las que no usan agentes no consumen tu uso de Claude:

```bash
cd app && node build.mjs
OFFICE_SELFTEST=smoke OFFICE_HOME=/tmp/o-smoke npx electron .      # arranque básico (la que corre Actions)
OFFICE_SELFTEST=boards OFFICE_HOME=/tmp/o-boards npx electron .    # pizarra y pantalla
OFFICE_SELFTEST=catalog OFFICE_HOME=/tmp/o-cat npx electron .      # editores y catálogos
```

`OFFICE_SELFTEST_SHOTS=/ruta` guarda capturas de cada paso. La prueba completa (`npm run selftest`) usa agentes reales y consume un poco de tu uso de Claude. La lista de modos está en `app/README.md`.

Si tu cambio toca algo visible, adjunta capturas de antes y después en el PR.

## Reglas del proyecto

- **Permisos idénticos a Claude Code.** Office nunca inventa reglas propias ni usa `bypassPermissions`. Si algo necesita permiso en la terminal, también lo necesita en Office.
- **Arte original.** No se aceptan sprites copiados o calcados de otros juegos. Inspirarse en un estilo está bien; copiar no.
- **Idiomas:** el código, los comentarios y los nombres van en inglés; la interfaz, la documentación, los issues y los PRs van en español. Si no hablas español, escribe en inglés: también te leemos.
- **Nombres:** `camelCase` en el código y `snake_case` en datos guardados.
- **Lo del usuario se respeta:** todo lo que personaliza vive en `~/.office/` y una actualización nunca debe borrarlo.

## Mandar un pull request

1. Haz un fork y crea una rama desde `main` con un nombre descriptivo (`arreglo-tarjeta-permiso`, `skin-nocturna`).
2. Haz cambios pequeños y enfocados; un PR por tema.
3. Corre `node build.mjs` y al menos la autoprueba `smoke`.
4. Abre el PR contra `main` llenando la plantilla. Actions compila y prueba la app en macOS, Windows y Linux.
5. Alguien del equipo lo revisa. Puede que pidamos cambios: no es personal, es para que Office siga siendo estable.

Al mandar un PR aceptas que tu aporte se publique bajo la licencia del proyecto: Apache 2.0 para el código y CC BY 4.0 para el arte.

## Paquetes de sprites

En el selector de skins de la barra de arriba elige «📦 Paquetes de sprites…» → «Exportar plantilla». Office guarda un PNG por pieza en `~/.office/custom/skins/<nombre>/`; repíntalos y elige tu paquete en el mismo selector. Para proponer un paquete oficial, abre un issue con la plantilla «Paquete de sprites» y adjunta capturas.

## Reportar una vulnerabilidad

No abras un issue público. Sigue los pasos de [SECURITY.md](SECURITY.md).
