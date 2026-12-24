# Workburg by igitweb

**Your computer as a pixel-art city where your AI agents go to work.**

Workburg is a free, open-source desktop app that lets you use [Claude Code](https://code.claude.com) without fighting the terminal. Every folder on your computer becomes an office with its own agent; companies are buildings with a director and a meeting room, and the general assistant works from the town hall.

[Versión en español](README.es.md) · [Downloads](https://github.com/igitweb/workburg/releases/latest) · [Ideas and bugs](https://github.com/igitweb/workburg/issues) · [Contributing](CONTRIBUTING.md)

![The Workburg city](docs/img/en/city.png)

> ⚠️ **Beta.** Workburg works, but it is still young: expect changes and the odd bug. Tell us what you find with the 💡 button in the app.

> The app speaks **English and Spanish** and follows your system language; you can switch it from the top bar. Want it in your language? See [Translating](CONTRIBUTING.md#translations).

## What it does

- **A city that is your computer.** Build streets, buildings, parks and decorations, city-builder style. Every piece maps to something real in Claude Code:

  | In the city | On your computer |
  |---|---|
  | Town hall | The general assistant, in your home folder |
  | Building | A company or large project (a folder with its `CLAUDE.md`) |
  | Director | The agent with that company's context |
  | Office | A project: a folder with its own agent |
  | General meeting | The assistant hands out work across buildings |
  | Post-its | Each agent's tasks |

- **Keep an eye on them from your phone.** In ⚙️ you can turn on Remote Control for every Claude agent (it needs a Claude account, not an API key) and keep the computer from sleeping: never, only while agents work, or always.
- **The same permissions as the terminal.** Workburg does not invent rules: it uses your `settings.json`, hooks, permission modes and `CLAUDE.md` as they are. When an agent wants to write a file or run a command, a card asks you to **Allow** or **Deny**.
- **Whiteboard.** An infinite canvas with notes, arrows, frames, sketches, images and links. The agent reads it, tells you what it understood and waits for your go-ahead.
- **Screen.** A browser, a viewer for PDFs, video, images and Markdown slides, and a read-only view of the agent's terminal.
- **Meetings.** Directors and the mayor hand out assignments; messengers walk the streets and reports come back on their own.
- **Several providers.** Each agent can work with Claude, ChatGPT (the Codex agent) or Gemini (Gemini CLI), using your own subscription.
- **Make it yours.** Four skins, character and building editors, a decorating mode for rooms, and sprite packs so any artist can repaint the city. Everything you customize lives in `~/.office/` and survives updates.
- **Agents take breaks.** Idle agents stroll to the park and hurry back when you need them.

| Whiteboard | Screen |
|---|---|
| ![Whiteboard](docs/img/en/whiteboard.png) | ![Screen](docs/img/en/screen.png) |
| **A decorated office** | **Sticker skin** |
| ![An office](docs/img/en/office.png) | ![Sticker skin](docs/img/en/skin-sticker.png) |

## Install

Grab the installer for your system from [Releases](https://github.com/igitweb/workburg/releases/latest):

| System | File | Note |
|---|---|---|
| macOS (Apple Silicon) | `.dmg` | Not signed yet: the first time, right-click the app → **Open**. |
| Windows 10/11 | `.exe` | Not signed yet: on the SmartScreen warning, **More info** → **Run anyway**. Installs per user, no admin needed. |
| Linux (x64) | `.AppImage` | `chmod +x Workburg*.AppImage` and run it. |

**Requirements:** a [Claude](https://claude.ai) account (Pro, Max, Team or Enterprise) or an Anthropic Console account. You don't need to install Claude Code: Workburg ships its own and, if you're not signed in, walks you through Anthropic's official sign-in page. Workburg never sees your password.

> Several agents working at once use up your Claude limits faster. Workburg itself is free; usage comes from your own account.

**Updates:** from 0.8.0 on, Workburg shows an ⬆ button when there is a new version. On Windows and Linux one click downloads and installs it; on macOS it opens the download page (Apple only lets signed apps update themselves). Every version also stays in Releases with its notes and installers. Claude Code updates by itself, without waiting for a new Workburg; you can turn that off in ⚙️ Settings.

## Privacy and security

- Everything runs on your computer. Workburg has no server and collects no data. It only asks GitHub whether there is a new Workburg, and npm (where Anthropic publishes it) whether there is a new Claude Code.
- Agents only do what your Claude Code permissions allow; anything else, they ask.
- The first time an agent enters a folder, Workburg asks you to trust it, just like the terminal.
- The 💡 button only opens GitHub with an issue that you review and post from your own account.
- Found a vulnerability? Report it privately as described in [SECURITY.md](SECURITY.md).

## Run from source

```bash
git clone https://github.com/igitweb/workburg.git
cd workburg/app
npm install
npm start
```

You need Node.js 22 or newer. The developer guide, architecture and self-tests are in [`app/README.md`](app/README.md) (in Spanish). [`poc-permisos/`](poc-permisos/README.md) is the proof of concept that validated the permissions behave exactly like the CLI.

## Roadmap

- Signed installers for Windows and macOS.
- Intel Mac build and a `.deb` package.
- Official hand-drawn sprite packs, plus sprites for characters and rooms.
- More interface languages.
- Voice notes on the whiteboard, an interactive terminal and simulators on the screen.
- Meetings without approving every assignment.

Want to help with one? Look for [`good first issue`](https://github.com/igitweb/workburg/labels/good%20first%20issue) or [`help wanted`](https://github.com/igitweb/workburg/labels/help%20wanted), or pitch your idea in [Discussions](https://github.com/igitweb/workburg/discussions).

## Community

- [Contributing](CONTRIBUTING.md)
- [Code of conduct](CODE_OF_CONDUCT.md)
- [Security](SECURITY.md)
- [Changelog](CHANGELOG.md)

## License

- The code is [Apache 2.0](LICENSE).
- The pixel art (characters, buildings, furniture, decorations and icon) is [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- The installers include the **Claude Code** executable, which belongs to Anthropic and is **not** open source; it is governed by [Anthropic's terms](https://code.claude.com/docs/en/legal-and-compliance). See [NOTICE](NOTICE).

Workburg by igitweb is an independent project by [IGITWEB](https://github.com/igitweb). It is not an official product of Anthropic, OpenAI or Google. Claude and Claude Code are trademarks of Anthropic.
