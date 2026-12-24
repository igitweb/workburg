# Contributing to Workburg by igitweb

[Español](CONTRIBUTING.es.md)

Thanks for wanting to help! Workburg is a young project and every contribution counts: code, art, translations, testing on your system or bug reports.

By taking part you agree to the [code of conduct](CODE_OF_CONDUCT.md).

## Ways to help

- **Report a bug or suggest an idea:** open an [issue](https://github.com/igitweb/workburg/issues/new/choose) or use the 💡 button in the app.
- **Ask a question or show off your city:** use [Discussions](https://github.com/igitweb/workburg/discussions).
- **Code:** look for [`good first issue`](https://github.com/igitweb/workburg/labels/good%20first%20issue) or [`help wanted`](https://github.com/igitweb/workburg/labels/help%20wanted). For anything big, comment on an issue first so we can agree on the approach.
- **Art:** sprite packs for the city (see "Sprite packs" below).
- **Translations:** the interface speaks Spanish and English. See "Translations" below.
- **Testing on Windows and Linux:** that is where Workburg has been tested the least. Tell us how it runs on your machine.

Issues, pull requests and discussions are welcome in English or Spanish.

## Getting set up

```bash
git clone https://github.com/igitweb/workburg.git
cd workburg/app
npm install
npm start          # builds the interface and opens Workburg
```

You need Node.js 22 or newer, and a Claude account to talk to the agents. The technical guide (architecture, environment variables and self-tests) is in [`app/README.md`](app/README.md), in Spanish.

> To keep your test city apart from your real one, start with another data folder: `OFFICE_HOME=/tmp/office-test npm start`.

## Self-tests

Workburg ships self-tests that open the real app and drive it on their own. The ones without agents don't use your Claude usage:

```bash
cd app && node build.mjs
OFFICE_SELFTEST=smoke OFFICE_HOME=/tmp/o-smoke npx electron .      # basic start-up (the one CI runs)
OFFICE_SELFTEST=boards OFFICE_HOME=/tmp/o-boards npx electron .    # whiteboard and screen
OFFICE_SELFTEST=catalog OFFICE_HOME=/tmp/o-cat npx electron .      # editors and catalogs
```

`OFFICE_SELFTEST_SHOTS=/path` saves a screenshot of each step. The full test (`npm run selftest`) uses real agents and spends a little of your Claude usage. Self-tests run in Spanish unless you set `OFFICE_LANG`.

If your change touches anything visible, attach before and after screenshots to the PR.

## Project rules

- **Permissions identical to Claude Code.** Workburg never invents its own rules or uses `bypassPermissions`. If something needs permission in the terminal, it needs it in Workburg too.
- **Original art.** Sprites copied or traced from other games are not accepted. Being inspired by a style is fine; copying is not.
- **Languages:** code, comments and identifiers are in English.
- **Interface text:** every visible string goes through `t('…')` (see "Translations"). When you add one, add its English version too.
- **Naming:** `camelCase` in code and `snake_case` in saved data.
- **The user's things are sacred:** everything they customize lives in `~/.office/`, and an update must never delete it.

## Sending a pull request

1. Fork the repo and create a branch from `main` with a descriptive name (`fix-permission-card`, `night-skin`).
2. Keep changes small and focused: one topic per PR.
3. Run `node build.mjs` and at least the `smoke` self-test.
4. Open the PR against `main` and fill in the template. Actions builds and tests the app on macOS, Windows and Linux.
5. A maintainer reviews it. We may ask for changes: it's not personal, it keeps Workburg stable.

By sending a PR you agree that your contribution is published under the project's licenses: Apache 2.0 for code and CC BY 4.0 for art.

## Translations

The interface uses `t()` from `src/renderer/i18n.js` (or `src/main/i18n.js` in the main process). The key is the Spanish text as written, and each language has a dictionary in `app/src/locales/<language>/`:

```js
t('Rentar oficina')            // → "Rent an office" in English
t('Piso {n}', { n: 2 })        // variables go in braces
```

- **Fix or complete the English:** edit the files in `app/src/locales/en/`. When a translation is missing, the app shows the Spanish text.
- **Add a language:** copy `app/src/locales/en/` to `app/src/locales/<code>/` (for example `pt`), translate the values without touching the keys, import it in `app/src/locales/index.js` and add it to `LANGUAGES`. Try it with `OFFICE_LANG=pt npm start`.
- Agents answer in the language you write to them in; that doesn't depend on the interface.

## Sprite packs

In the skin picker on the top bar choose "📦 Sprite packs…" → "Export template". Workburg saves one PNG per piece in `~/.office/custom/skins/<name>/`; repaint them and pick your pack in the same menu. To propose an official pack, open an issue with the "Sprite pack" template and attach screenshots.

## Reporting a vulnerability

Don't open a public issue. Follow [SECURITY.md](SECURITY.md).
