# OpenCode Telegram Notify — Enhanced Fork

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![OpenCode plugin](https://img.shields.io/badge/OpenCode-plugin-111111)](https://github.com/evo06project-jpg/opencode-telegram-notify-enhanced)
[![Telegram bot](https://img.shields.io/badge/Telegram-bot-26A5E4?logo=telegram&logoColor=white)](https://core.telegram.org/bots)

A Telegram remote control and notification bridge for **OpenCode** — approve
permission requests, answer questions, start new tasks, switch models and
effort levels, follow running sessions and receive the screenshots and files
produced during a turn, all from a private Telegram chat.

> Enhanced community fork of
> [`Hamza-Abili/opencode-telegram-notify`](https://github.com/Hamza-Abili/opencode-telegram-notify)
> (MIT). See [Credits & license](#credits--license).

---

## Table of contents

- [Highlights](#highlights)
- [How it works](#how-it-works)
- [Requirements](#requirements)
- [Installation](#installation)
- [Configuration](#configuration)
- [Configuration reference](#configuration-reference)
- [Commands](#commands)
- [Screenshots and file artifacts](#screenshots-and-file-artifacts)
- [Voice, speech-to-text and TTS](#voice-speech-to-text-and-tts)
- [Security & privacy](#security--privacy)
- [Development](#development)
- [Watchdog helper](#watchdog-helper)
- [Credits & license](#credits--license)

---

## Highlights

### Notifications and approvals
- 🔐 **Permission requests** with tap-only buttons (`Allow once`, `Always`, `Reject`) — nothing is ever auto-approved.
- ❓ **Questions and forms** answered right from Telegram, including multi-select and text fields.
- ✅ **Task lifecycle notifications** for completed, failed and cancelled runs, with answer previews and diff summaries.
- 🏃 **Running-now view** with parent tasks, live subagents, elapsed time and cost.
- 📊 **Usage, cost, budgets and digests** — daily/weekly summaries, per-session and daily spend limits, CSV/chart/heatmap exports.
- 🌙 **Quiet hours**, session muting, ignored titles/agents and `/stop` silencing.

### Task creation and session control
- ➕ **New session button** right on the reply keyboard and in the inline ☰ menu: pick a project, agent, model, effort level and optionally a delayed start, then send the task text.
- 🧠 **Model picker with providers and effort/reasoning levels** — shows `Provider / Model` and lets you choose model variants such as `minimal`, `low`, `medium`, `high`, `max` or the host default.
- 🔍 **Cross-page model search** by model name, provider name or ID — no more paging through dozens of models.
- 🛠 **Per-session controls**: switch model/effort/agent, inspect context usage, compact context, export transcript, browse files, run project commands and skills, view git status/diff, commit and push.
- 💬 **Reply to any notification** to continue that exact session; plain text goes to the selected or newest active session.
- 📎 **Incoming attachments**: photos, videos, documents and voice messages (up to 20 MB), including albums as one task.
- 🧩 **Templates, scheduled tasks and repeats**: save a task as a template, run later or on a schedule, repeat last task.

### Power features
- 🌿 **Git worktrees**: list, create, remove and start tasks in worktrees from Telegram.
- 🐙 **GitHub panel**: open issues and pull requests for the current project (optional `GITHUB_TOKEN` for private repos).
- 🗂 **Project switcher**, session search and transcript search.
- 🗣 **Voice replies and TTS**: spoken answers on tap or automatically, plus digest speech.
- 🔌 **Live status card** pinned in chat and updated as sessions run.
- 🌍 **Localization** in English, Russian, Italian and Chinese.

---

## How it works

The plugin runs inside the OpenCode host as a single bundled entry point
(`index.ts`). It long-polls the Telegram Bot API, routes updates to the
OpenCode client API, and keeps its lock/state files in the OS cache directory
(`~/.cache/opencode-telegram-notify/<token-hash>/` by default).

Only one plugin activation owns the Telegram poller lock at a time, so pending
questions and permissions survive restarts cleanly.

---

## Requirements

- **OpenCode** 1.18+ (v1/v2 client compatibility; the legacy entry point is
  exported as `./legacy`). Tested with OpenCode 2.x.
- A **Telegram bot token** from [@BotFather](https://t.me/BotFather) and the
  private chat ID where the bot should talk to you.
- **Node.js 22+** only if you rebuild the bundle or run the watchdog script.
  The bundled plugin itself has zero runtime dependencies.
- Optional: `uv`/`uvx` for local speech-to-text and TTS backends, or your own
  endpoint/command configuration.
- Optional: `git` for worktrees and the git panel.

---

## Installation

### 1. Clone the repository into your OpenCode config directory

```bash
mkdir -p ~/.config/opencode/local-plugins
git clone https://github.com/evo06project-jpg/opencode-telegram-notify-enhanced.git \
  ~/.config/opencode/local-plugins/opencode-telegram-notify
```

On Windows PowerShell the target directory is typically:

```powershell
%USERPROFILE%\.config\opencode\local-plugins\opencode-telegram-notify
```

### 2. Create a Telegram bot

1. Talk to [@BotFather](https://t.me/BotFather), run `/newbot` and copy the bot token.
2. Send a message to your new bot.
3. Find your private chat ID (for example with a Telegram ID helper bot or the
   `getUpdates` API) and your numeric Telegram user ID.

> Never commit real tokens, chat IDs or user IDs to git. Use environment
> variables as shown below.

### 3. Configure OpenCode

Add the plugin to your `opencode.json` (or `opencode.jsonc`). Keep the token and
IDs in environment variables:

```json
{
  "plugins": [
    {
      "package": "./local-plugins/opencode-telegram-notify",
      "options": {
        "telegram": {
          "botToken": "${TELEGRAM_BOT_TOKEN}",
          "chatId": "${TELEGRAM_CHAT_ID}",
          "allowedUserIds": ["${TELEGRAM_USER_ID}"]
        },
        "language": "en",
        "privateOnly": true,
        "artifacts": true
      }
    }
  ]
}
```

Set the environment variables in the shell/service that launches OpenCode, for
example:

```bash
export TELEGRAM_BOT_TOKEN="123456:replace-with-your-token"
export TELEGRAM_CHAT_ID="replace-with-your-private-chat-id"
export TELEGRAM_USER_ID="replace-with-your-telegram-user-id"
```

Restart OpenCode (or trigger a plugin reload). Then send `/start` to the bot —
it will confirm the connection and show your chat ID.

### 4. Optional: pin projects and tune options

```json
{
  "projects": {
    "myapp": "/absolute/path/to/myapp",
    "backend": "/absolute/path/to/backend"
  },
  "digest": { "enabled": true, "at": "21:00", "weekly": true },
  "budget": { "sessionUsd": 5, "dailyUsd": 10 },
  "tts": { "enabled": true, "auto": false, "digest": false }
}
```

Project aliases are lowercase, and directories must be absolute paths.

---

## Configuration reference

All options live under the plugin's `options` object.

### Telegram and general

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `telegram.botToken` | string | — | Telegram bot token. Supports `${ENV_VAR}` expansion. |
| `telegram.chatId` | string | — | Target private chat ID. Supports `${ENV_VAR}`. |
| `telegram.allowedUserIds` | string[] | `[]` | Only these Telegram user IDs may control the bot. Empty allows any member of the configured chat. |
| `language` | `"en" \| "ru" \| "it" \| "zh"` | `"en"` | Bot interface language. |
| `privateOnly` | boolean | `true` | Serve private chats only; ignore groups/supergroups. |
| `interactions` | boolean | `true` | Enable inline tap buttons. When `false`, notifications only. |
| `artifacts` | boolean | `true` | Automatically send files/images produced in the newest turn. |
| `projects` | object | `{}` | Project alias → absolute directory. |
| `maxMessageChars` | number | `3800` | Max characters per formatted message (500–3900). |
| `hideCommands` | boolean | `false` | Hide command/tool arguments from notification bodies. |
| `idleDebounceMs` | number | `2000` | Debounce before an idle/completion notification fires. |
| `idleCooldownMs` | number | `120000` | Minimum gap between completion notices per session; `0` disables. |
| `delivery` | `"steer" \| "queue"` | `"steer"` | How prompts are delivered to an already-running session. |
| `lockDir` | string | OS cache | Optional absolute override for lock/state files. |
| `logFile` | string | — | Optional append-only debug log file. |

### Notifications, limits and summaries

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `events.permission` | boolean | `true` | Notify on permission requests. |
| `events.question` | boolean | `true` | Notify on questions/forms. |
| `events.idle` | boolean | `true` | Notify when a task completes. |
| `events.error` | boolean | `true` | Notify on failures and cancellations. |
| `events.usage` | boolean | `true` | Include cost/token usage in completion notifications. |
| `ignore.titles` | string[] | `[]` | Skip sessions whose title contains one of these substrings. |
| `ignore.agents` | string[] | `[]` | Skip sessions started by these agent names. |
| `digest.enabled` | boolean | `false` | Enable scheduled spend digest. |
| `digest.at` | `"HH:MM"` | `"21:00"` | Local time for the digest. |
| `digest.weekly` | boolean | `false` | Also send a weekly summary on Mondays. |
| `budget.sessionUsd` | number | `0` | Warn when one session exceeds this USD amount (`0` = off). |
| `budget.dailyUsd` | number | `0` | Warn when daily spend exceeds this USD amount (`0` = off). |
| `progress.enabled` | boolean | `false` | Post/update a live "working" message during long runs. |
| `progress.afterMs` | number | `45000` | Start progress messages after this much busy time. |
| `progress.everyMs` | number | `60000` | Refresh interval for progress messages. |
| `context.autoCompactPercent` | number | `0` | Auto-compact before a prompt when estimated context crosses this percent (`0` = off). |

### Integrations

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `github.repo` | string | auto | `owner/repo` override for non-GitHub-clone directories. |
| `github.token` | string | `${GITHUB_TOKEN}` | Optional token for private repos / higher rate limits. |
| `transcription.enabled` | boolean | `true` | Try transcribing incoming voice/audio before attaching. |
| `transcription.endpoint` | string | — | OpenAI-compatible `/audio/transcriptions` URL. |
| `transcription.apiKey` | string | — | Bearer token for the transcription endpoint. |
| `transcription.endpointModel` | string | `"whisper-1"` | Model name for the HTTP endpoint. |
| `transcription.command` | string | — | Custom command; `{file}` is replaced by the audio path. |
| `transcription.model` | string | `"small"` | Local faster-whisper model (`tiny`, `base`, `small`, `medium`, …). |
| `transcription.language` | string | chat language | Spoken language, or `auto`. |
| `transcription.device` | string | `"cpu"` | Local device (`cuda` needs cuBLAS). |
| `transcription.computeType` | string | `"int8"` | CTranslate2 compute type. |
| `transcription.uvxPath` | string | — | Explicit path to `uvx` if not on `PATH`. |
| `transcription.cacheDir` | string | — | Optional `UV_CACHE_DIR` for spawned `uvx`. |
| `transcription.hfHome` | string | — | Optional `HF_HOME` for whisper models. |
| `transcription.timeoutMs` | number | `180000` | Timeout per transcription run. |
| `tts.enabled` | boolean | `false` | Enable spoken replies and the `🔊 Speak` button. |
| `tts.auto` | boolean | `false` | Automatically speak every completed answer. |
| `tts.digest` | boolean | `false` | Speak daily/weekly digests. |
| `tts.voice` | string | language default | Voice id, e.g. `en-US-AriaNeural` or `ru-RU-DmitryNeural`. |
| `tts.command` | string | — | Custom TTS command with `{input}` and `{output}` placeholders. |
| `tts.maxChars` | number | `1200` | Maximum characters sent to synthesis. |
| `tts.uvxPath` | string | — | Explicit path to `uvx` if not on `PATH`. |
| `tts.cacheDir` | string | — | Optional `UV_CACHE_DIR` for spawned `uvx`. |
| `tts.timeoutMs` | number | `120000` | Timeout per synthesis run. |

---

## Commands

| Command | What it does |
| --- | --- |
| `/start` | Connect, show chat ID and enable notifications. |
| `/stop` | Silence notifications in this chat. |
| `/menu` | Open the inline control panel with every action. |
| `/task <project> <text>` | Create a new session in a project and send the task. |
| `/sessions [project]` | List sessions and pick one to answer or manage. |
| `/reply <text>` | Reply to the selected/last session. |
| `/last [project]` | Show the last answer of a session. |
| `/again` | Repeat the last task with the same project/agent/model/effort. |
| `/templates` | Saved task templates: run, schedule, edit, rename, delete. |
| `/abort [project]` | Interrupt the running task. |
| `/running` | Show live tasks and subagents. |
| `/scheduled` | List scheduled jobs, edit, snooze, repeat or cancel. |
| `/attach` | Explain how to send photos, videos, voice and documents. |
| `/stats [today\|24h\|week\|month\|all]` | Cost/token statistics with chart, heatmap and CSV export. |
| `/cost` | Current spend and budget limits. |
| `/digest [week\|yesterday]` | Spend digest for today, yesterday or the week. |
| `/find <text>` | Search inside conversation transcripts. |
| `/commands` | Browse and run custom commands of the project. |
| `/skills` | Browse and run project skills. |
| `/github` | Issues and pull requests for the current project. |
| `/worktrees` | List, create, remove git worktrees or start a task in one. |
| `/live` | Pin/unpin the live status card. |
| `/settings` | Notification, budget, digest, quiet hours, voice and context settings. |
| `/status` | Plugin state, active limits and projects. |
| `/setup` | Show a copy-paste configuration snippet. |
| `/diag` | Diagnostics: why notifications might not be arriving. |
| `/help` | Command reference. |

The persistent reply keyboard also includes **☰ Menu**, **🎯 Task**,
**➕ New session**, **🗂 Sessions**, **✍️ Reply**, **🏃 Running now**,
**📊 Stats**, **⚙️ Settings**, **ℹ️ Status**, **❓ Help** and **📎 Attach**.

---

## Screenshots and file artifacts

OpenCode displays screenshots and images returned by tools (for example, image
`read` calls, browser/QA screenshots, generated renders that were opened). The
plugin collects those attachments from the newest turn and delivers them to
Telegram automatically when `artifacts` is enabled:

- Top-level `file`/`image` message parts and nested tool-output attachments are both supported.
- Screenshots are sent as photos, other files as documents.
- Duplicate attachments from the same turn are sent once.
- Old screenshots from previous turns are not resent.
- Up to **10 attachments per turn** are delivered.
- The **📎 Files** button on a completion notification resends the turn's files on demand.
- Images referenced by Markdown links in the final answer are also picked up.

---

## Voice, speech-to-text and TTS

- Incoming **voice messages** and audio files are transcribed automatically
  (local faster-whisper via `uvx` by default) and attached as text context; if
  transcription fails, the original audio is still forwarded to the agent.
- Outgoing **TTS** uses `edge-tts` via `uvx` by default, or a custom command.
- Enable the `🔊 Speak` button with `tts.enabled`; use `tts.auto` for automatic
  speech of completed answers and `tts.digest` for spoken digests.
- All model downloads/caches stay local; no extra credentials are required for
  local STT/TTS.

---

## Security & privacy

- **Private chat only by default** (`privateOnly: true`). Group chats are
  ignored even if their ID is configured.
- Set `telegram.allowedUserIds` to restrict control to your own Telegram user ID.
- Permission requests are **tap-only** — the plugin never auto-approves anything.
- Keep `botToken`, `chatId` and `allowedUserIds` out of version control. The
  recommended setup uses `${ENV_VAR}` expansion in `opencode.json`.
- State, locks, reply mapping and caches are stored locally under the OS cache
  directory; the repository contains no credentials or personal data.
- For `GITHUB_TOKEN`, grant only the minimum scopes needed for private repos.
- `hideCommands: true` hides command/tool arguments in notification bodies for
  additional privacy on screen.

---

## Development

The plugin entry point `index.ts` is a generated bundle. Source files live in
`src2/`.

```bash
npm install        # installs esbuild (build-only dependency)
npm run bundle     # rebuilds index.ts from src2/
```

See [`scripts/README.md`](scripts/README.md) for details about the bundling
workflow. The bundled plugin has zero runtime dependencies.

Repository layout:

```text
src2/              TypeScript source (plugin logic, i18n catalogs, helpers)
scripts/           bundle builder and heartbeat watchdog
index.ts           generated self-contained plugin entry point
package.json       metadata and build scripts
LICENSE            MIT license (original copyright retained)
CHANGELOG.md       notable changes
```

---

## Watchdog helper

`scripts/watchdog.mjs` can be scheduled with cron/Task Scheduler/systemd to warn
you in Telegram if the OpenCode host heartbeat goes stale and to announce when
it recovers. Provide credentials via environment variables:

```bash
TELEGRAM_BOT_TOKEN="..." TELEGRAM_CHAT_ID="..." node scripts/watchdog.mjs
```

Optional variables: `TELEGRAM_HEARTBEAT`, `OPENCODE_TG_STATE`,
`WATCHDOG_STALE_MS` (default `180000`), `WATCHDOG_LANG` (`en|ru|it|zh`, default
`ru`).

---

## Credits & license

This project is an enhanced fork of
[`Hamza-Abili/opencode-telegram-notify`](https://github.com/Hamza-Abili/opencode-telegram-notify).
The original copyright and MIT license are retained in [`LICENSE`](LICENSE).

Enhancements in this fork include provider/effort model pickers, cross-page
model search, one-tap new session creation, screenshot/artifact forwarding,
expanded Russian localization and additional fixes — see
[`CHANGELOG.md`](CHANGELOG.md).

Licensed under the **MIT License**.
