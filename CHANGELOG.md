# Changelog

All notable changes to Workburg by igitweb (Office by igitweb until 0.6.2). The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [SemVer](https://semver.org/). While the version starts with 0, any minor version may bring big changes.

## [Unreleased]

## [0.9.0] - 2026-12-23

### Added
- **Claude Code updates by itself:** Workburg downloads the newest Claude Code that Anthropic publishes, tests it and uses it in new conversations, without waiting for a new Workburg or needing admin rights. If anything fails, it keeps the one it was using. Turn it off in ⚙️ Settings to use the one that ships with Workburg.

### Fixed
- Settings showed a stray "null" under Remote Control when it was off.

## [0.8.0] - 2026-12-23

### Changed
- **New name: Office by igitweb is now Workburg by igitweb.** Your city, conversations and settings stay where they were (`~/.office`). On macOS, delete the old "Office by igitweb" app after installing this one.
- **The app is now free and open source** (Apache 2.0 for code, CC BY 4.0 for art).
- Removed the 14-day trial and the license screen.
- The 💡 suggestions button files issues in this repository.

### Added
- **Updates from the app:** Workburg tells you when there is a new version. On Windows and Linux one click downloads and installs it; on macOS it opens the download page until the app is signed.
- **Settings (⚙️):** keep the computer awake (off, only while agents work, or always) and turn on Claude's Remote Control for every Claude agent, to follow them from claude.ai or your phone. Remote Control needs a Claude account, so it is hidden with an API key.
- **Model picker:** choose the Claude model in each agent's chat, or use one for every agent.
- **English interface.** Workburg follows the system language (Spanish or English) and can be switched from the top bar. Translations live in `app/src/locales/`.
- **Other AI providers:** each agent can work with Claude, ChatGPT (Codex agent) or Gemini (Gemini CLI), using the user's own subscription, over the Agent Client Protocol (ACP). Not yet tested with real accounts.
- Community files: contributing guide, code of conduct, security policy, issue and PR templates.
- CI runs the smoke test on every pull request.

## [0.6.2] - 2026-12-15

### Fixed
- Windows: installs into the user's folder, without asking for admin rights or a folder. Fixes the "Error opening file for writing" and "Office by igitweb cannot be closed" errors from 0.6.0.

### Added
- AppImage installer for Linux.
- Before each installer is published, Actions opens the packaged app and checks that it starts, runs its Claude Code and quits on its own.

## [0.6.0] - 2026-12-15

First beta with installers.

### Added
- Idle agents stroll to parks and plazas, and hurry back when they get work.
- 💡 suggestions button that opens a prefilled GitHub issue.
- "Connect your Claude account": when there's no session, Office runs Claude Code's official sign-in.
- Unsigned installers for macOS and Windows.
- Character and building editors, decorating mode, 6 building models and sprite packs.
- Infinite whiteboard the agent reads and writes, and a screen with browser, viewer and terminal.
- City builder, four skins, meetings with messengers and multi-floor buildings.
- Permission, question and plan cards with the same rules as Claude Code.

[Unreleased]: https://github.com/igitweb/workburg/compare/v0.9.0...HEAD
[0.9.0]: https://github.com/igitweb/workburg/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/igitweb/workburg/releases/tag/v0.8.0
[0.6.2]: https://github.com/kaayro/office-feedback/releases/tag/v0.6.2
[0.6.0]: https://github.com/kaayro/office-feedback/releases/tag/v0.6.0
