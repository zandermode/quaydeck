<div align="center">

# Quaydeck

**A local-first Windows workbench for AI accounts, subscription CLIs, and local models.**

Discovery · multi-agent workflows · model routing · token, quota and budget tracking · reviewable execution

[![Download for Windows](https://img.shields.io/badge/Download-Windows%20Installer-b8e62e?style=for-the-badge&logo=windows&logoColor=black)](https://github.com/zandermode/quaydeck/releases/latest)
[![Release](https://img.shields.io/github/v/release/zandermode/quaydeck?style=flat-square)](https://github.com/zandermode/quaydeck/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](LICENSE)
[![Tests](https://img.shields.io/badge/tests-22%20passed-brightgreen?style=flat-square)](DEVELOPMENT.md)

[Latest release](https://github.com/zandermode/quaydeck/releases/latest) · [Quick start](#quick-start) · [Supported tools](#supported-tools) · [Security](#security-and-privacy) · [中文完整手册](README.md)

</div>

![Quaydeck dashboard](docs/screenshots/dashboard.png)

> Screenshots use an isolated demo database with fictional data.

## What it does

- **One asset view** for local AI tools, CLI accounts, model availability, quota windows and reset times.
- **Task-aware routing** based on quality, capabilities, price, budgets and remaining quota.
- **Multi-agent execution** with SINGLE, REVIEW, TEAM, DEBATE, CONSENSUS and COMPETITION modes.
- **Token and cost analytics** for local CLI telemetry and platform calls, broken down by project, model and agent.
- **Reviewable actions** with file diffs, command approvals, execution logs, human intervention and resumable steps.
- **Local data storage** with Windows-user credential encryption. Quaydeck does not import system browser cookies or display CLI tokens.

## Supported tools

| Category          | Examples                                                                       | Notes                                                                       |
| ----------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| Subscription CLIs | Codex, Qoder CLI Global / CN, CodeBuddy CLI, OpenCode, Claude Code, Gemini CLI | Uses each CLI's own login; connection checks perform a minimal real request |
| Local models      | Ollama, LM Studio, OpenAI-compatible / Anthropic / Gemini / New API endpoints  | Local discovery, protocol adapters and encrypted API keys                   |
| Desktop IDEs      | Cursor, Qoder, Trae, WorkBuddy, MiniMax Code and others                        | Discovery and launching only; IDE chat is not a headless model backend      |
| Web AI            | Claude, Gemini, Perplexity and others                                          | Isolated browser sessions; selectors may break when sites change            |
| Extensions        | MCP stdio, custom connectors, workflows and local training                     | Runs with the permissions granted to the current user                       |

TRAE CLI and MiniMax Code CLI are implemented but still require a valid login and available quota. An incomplete WorkBuddy bundled CLI is not imported as a working backend.

## Quick start

1. Download `Quaydeck-*-Setup.exe` from [Releases](https://github.com/zandermode/quaydeck/releases/latest). If only `.part01of06` archive parts are available, follow the merge instructions at the top of the release and verify the SHA-256.
2. Launch Quaydeck and open **AI Assets → Sync local logins**, or run **Scan local tools**.
3. Select **Test connection** for a CLI. A minimal prompt verifies inference; on success, the default model is enabled for routing.
4. Create a project, set its budget and model scope, then start with a SINGLE task.
5. Review requested file, command, network or browser actions before approving them.

**Requirements:** Windows 10 / 11 x64. The desktop app includes its runtime. External CLIs, MCP, Python, Git and training may require their own installations.

**Unsigned installer:** Windows may report an unknown publisher. Download only from this repository's Releases and verify the SHA-256 in `update.json`. A checksum verifies file integrity, not publisher identity.

## Security and privacy

Quaydeck is a preview, **not a complete OS-level sandbox or enterprise isolation boundary**. External programs run with the current user's permissions. Use only trusted binaries, directories and projects. File, code, network and browser capabilities require account permissions and task-level approval. Usage telemetry may be incomplete after rotated history, across devices, or when fields are unavailable; it is not a substitute for provider billing.

See the [Chinese guide](README.md) for the full manual, data/update behavior, training, connector specifications and known limitations.

## Contributing

Issues, reproducible reports, CLI output fixtures, documentation improvements and pull requests are welcome. Run `npm test` and `npm run build` before submitting changes. See [DEVELOPMENT.md](DEVELOPMENT.md) for details.

## License

[MIT](LICENSE)
