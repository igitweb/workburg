# Security

[Español](SECURITY.es.md)

Workburg runs AI agents that can read and change files on your computer, always under each agent's own permissions (Claude Code, Codex or Gemini CLI). That's why we take any hole that gets around those permissions seriously.

## Supported versions

While Workburg is in beta, only the latest version gets security fixes.

| Version | Supported |
|---|---|
| The latest one in [Releases](https://github.com/igitweb/workburg/releases/latest) | ✅ |
| Older ones | ❌ |

## Reporting a vulnerability

**Don't open a public issue.** Use GitHub's private reporting:

1. Go to the repository's [Security](https://github.com/igitweb/workburg/security) tab.
2. Click **Report a vulnerability**.
3. Describe the problem, how to reproduce it, your version and system, and the impact you expect.

We'll answer within 7 days. If the report is confirmed, we'll prepare a fix, publish a new version and credit you in the notes if you like.

## What we care about most

- An agent doing something its permissions deny, or without the permission card showing up.
- A web page, a file or whiteboard content making Workburg run code or actions you didn't approve.
- Leaks of credentials, tokens or files outside the folders you trusted.
- Problems in the installers or in downloading other providers' agents (hashes, paths).

## What is not an Workburg vulnerability

- Bugs in Claude Code, Codex or Gemini CLI themselves: report them to Anthropic, OpenAI or Google.
- Actions you approved on a permission card or through `allow` rules in your settings.
- The "unsigned app" warnings on macOS and Windows: we know, and signing is on the roadmap.
