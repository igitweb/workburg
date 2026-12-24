# Workburg by igitweb

**Tu computadora convertida en una ciudad pixel art donde trabajan tus agentes de IA.**

Workburg es una app de escritorio, gratis y de código abierto, para usar [Claude Code](https://code.claude.com) sin pelearte con la terminal. Cada carpeta de tu computadora se vuelve una oficina con su propio agente; las empresas son edificios con director y sala de juntas, y el asistente general despacha desde la alcaldía.

[English version](README.md) · [Descargas](https://github.com/igitweb/workburg/releases/latest) · [Sugerencias y errores](https://github.com/igitweb/workburg/issues) · [Cómo contribuir](CONTRIBUTING.es.md)

![La ciudad de Workburg](docs/img/ciudad.png)

> Workburg habla **español e inglés** y usa el idioma de tu sistema; lo puedes cambiar desde la barra de arriba. ¿Lo quieres en tu idioma? Mira [Traducciones](CONTRIBUTING.es.md#traducciones).

> ⚠️ **Beta.** Workburg funciona, pero todavía está verde: espera cambios y algún error. Cuéntanos lo que encuentres con el botón 💡 de la app.

## Lo que hace

- **Una ciudad que es tu computadora.** Construye calles, edificios, parques y decoración estilo city builder. Cada pieza corresponde a algo real de Claude Code:

  | En la ciudad | En tu computadora |
  |---|---|
  | Alcaldía | El asistente general, en tu carpeta personal |
  | Edificio | Una empresa o proyecto grande (una carpeta con su `CLAUDE.md`) |
  | Director general | El agente con el contexto de esa empresa |
  | Oficina | Un proyecto: una carpeta con su propio agente |
  | Junta general | El asistente reparte trabajo entre edificios |
  | Post-its | Las tareas de cada agente |

- **Síguelos desde el celular.** En ⚙️ puedes activar Remote Control para todos los agentes de Claude (pide una cuenta de Claude, no una clave de API) y evitar que la computadora se duerma: nunca, solo mientras trabajan los agentes o siempre.
- **Los mismos permisos que la terminal.** Workburg no inventa reglas: usa tus `settings.json`, hooks, modos de permiso y `CLAUDE.md` tal cual. Cuando un agente quiere escribir un archivo o correr un comando, te aparece una tarjeta para **Permitir** o **Negar**.
- **Pizarra.** Un lienzo infinito con notas, flechas, marcos, bocetos, imágenes y links. El agente la lee, te repite lo que entendió y espera tu visto bueno antes de trabajar.
- **Pantalla.** Navegador, visor de PDF, video, imágenes y presentaciones en Markdown, más la terminal del agente en solo lectura.
- **Juntas.** El director o el alcalde reparten encargos; los mensajeros caminan por las calles y los reportes regresan solos.
- **Varios proveedores.** Cada agente puede trabajar con Claude, con ChatGPT (agente Codex) o con Gemini (Gemini CLI), usando tu propia suscripción.
- **Personalízalo.** Cuatro skins, editor de personajes y de edificios, modo decorar para los cuartos y paquetes de sprites para que cualquier artista repinte la ciudad. Todo lo tuyo vive en `~/.office/` y sobrevive a las actualizaciones.
- **Los agentes descansan.** Cuando no tienen trabajo salen a pasear al parque, y regresan corriendo cuando los necesitas.

| Pizarra | Pantalla |
|---|---|
| ![Pizarra](docs/img/pizarra.png) | ![Pantalla](docs/img/pantalla.png) |
| **Oficina decorada** | **Skin Sticker** |
| ![Oficina](docs/img/oficina.png) | ![Skin Sticker](docs/img/skin-sticker.png) |

## Instalar

Descarga el instalador de tu sistema en [Releases](https://github.com/igitweb/workburg/releases/latest):

| Sistema | Archivo | Nota |
|---|---|---|
| macOS (Apple Silicon) | `.dmg` | Sin firma todavía: la primera vez, clic derecho sobre la app → **Abrir**. |
| Windows 10/11 | `.exe` | Sin firma todavía: en el aviso de SmartScreen, **Más información** → **Ejecutar de todas formas**. Se instala en tu usuario, sin pedir administrador. |
| Linux (x64) | `.AppImage` | `chmod +x Workburg*.AppImage` y ábrelo. |

**Requisitos:** una cuenta de [Claude](https://claude.ai) (Pro, Max, Team o Enterprise) o de Anthropic Console. No hace falta instalar Claude Code: Workburg trae el suyo y, si no tienes sesión, te guía para iniciarla en la página oficial de Anthropic. Workburg nunca ve tu contraseña.

> Varios agentes trabajando a la vez usan tu límite de Claude más rápido. Workburg no cobra nada; lo que consumes es de tu propia cuenta.

**Actualizaciones:** desde la 0.8.0, Workburg muestra un botón ⬆ cuando hay una versión nueva. En Windows y Linux se descarga e instala con un clic; en macOS abre la página de descarga (Apple solo deja actualizarse solas a las apps firmadas). Cada versión también queda en Releases con sus notas y sus instaladores. Claude Code se actualiza solo, sin esperar una versión nueva de Workburg; puedes apagarlo en ⚙️ Ajustes.

## Privacidad y seguridad

- Todo corre en tu computadora. Workburg no tiene servidor ni recoge datos. Solo le pregunta a GitHub si hay un Workburg nuevo, y a npm (donde lo publica Anthropic) si hay un Claude Code nuevo.
- Los agentes solo hacen lo que tus permisos de Claude Code dejan; lo demás te lo preguntan.
- La primera vez que un agente entra a una carpeta, Workburg te pide confirmar que confías en ella, igual que la terminal.
- El botón 💡 solo abre GitHub con un issue que tú revisas y publicas con tu cuenta.
- ¿Encontraste una vulnerabilidad? Repórtala en privado, como explica [SECURITY.md](SECURITY.md).

## Correrlo desde el código

```bash
git clone https://github.com/igitweb/workburg.git
cd workburg/app
npm install
npm start
```

Necesitas Node.js 22 o más reciente. La guía de desarrollo, la arquitectura y las autopruebas están en [`app/README.md`](app/README.md). [`poc-permisos/`](poc-permisos/README.md) es la prueba de concepto que validó que los permisos se comportan igual que en la CLI.

## Hoja de ruta

- Firmar los instaladores de Windows y macOS.
- Instalador para Mac con Intel y paquete `.deb`.
- Paquetes de sprites oficiales dibujados a mano, y sprites para personajes y cuartos.
- Más idiomas para la interfaz.
- Notas de voz en la pizarra, terminal interactiva y simuladores en la pantalla.
- Juntas sin tener que aprobar cada encargo.

¿Quieres ayudar con alguno? Busca los issues con la etiqueta [`good first issue`](https://github.com/igitweb/workburg/labels/good%20first%20issue) o [`help wanted`](https://github.com/igitweb/workburg/labels/help%20wanted), o propón tu idea en [Discussions](https://github.com/igitweb/workburg/discussions).

## Comunidad

- [Cómo contribuir](CONTRIBUTING.es.md)
- [Código de conducta](CODE_OF_CONDUCT.md)
- [Seguridad](SECURITY.md)
- [Cambios por versión](CHANGELOG.md)

## Licencia

- El código es [Apache 2.0](LICENSE).
- El arte pixel (personajes, edificios, muebles, decoración e ícono) es [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.es).
- Los instaladores incluyen el ejecutable de **Claude Code**, que es de Anthropic y **no** es software libre; se rige por los [términos de Anthropic](https://code.claude.com/docs/en/legal-and-compliance). Detalles en [NOTICE](NOTICE).

Workburg by igitweb es un proyecto independiente de [IGITWEB](https://github.com/igitweb). No es un producto oficial de Anthropic, OpenAI ni Google. Claude y Claude Code son marcas de Anthropic.
