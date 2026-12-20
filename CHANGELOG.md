# Changelog

## 0.9.0 — Enhanced fork

Based on `opencode-telegram-notify` 0.8.0 by Hamza-Abili (MIT).

### Added

- Provider + model labels in task and per-session model pickers.
- Effort / reasoning variant selection for models that expose `variants`
  (including a default option, plus preserving effort in scheduled tasks,
  templates, last-task snapshots and session controls).
- Cross-page model search by model name, provider name or IDs, with reset and
  empty-result states.
- One-tap **New session** action from the reply keyboard and the inline menu.
- Automatic delivery of screenshots and files shown in OpenCode tool outputs
  (for example image `read` results), with deduplication, safe file names and a
  10-attachment limit per turn.
- Expanded Russian localization and general translation fixes across
  English, Russian, Italian and Chinese catalogs.
- File/attachment routing without a pre-selected session.
- Watchdog helper script for host heartbeat monitoring.

### Fixed

- Preserved the selected effort variant through task creation, live session
  model switching, scheduled jobs and templates.
- Prevented duplicate or stale-turn screenshots from being re-sent.

## 0.8.0 — Upstream base

Original `opencode-telegram-notify` by Hamza-Abili: Telegram notifications for
permissions, questions, task lifecycle and usage, plus remote commands, menus,
digest, budgets, templates, scheduling, worktrees, GitHub panel, speech-to-text,
text-to-speech and interactive session controls.
