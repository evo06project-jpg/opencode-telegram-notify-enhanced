#!/usr/bin/env node
/**
 * opencode-telegram-notify watchdog.
 *
 * The plugin writes `heartbeat.json` into its shared state directory every
 * 15 seconds while the host process is alive. This script is meant to run from
 * the OS scheduler (Task Scheduler / cron / systemd timer): if the heartbeat is
 * missing or stale it sends one Telegram warning, and a recovery notice when
 * the host comes back.
 *
 * Usage:
 *   TELEGRAM_BOT_TOKEN=... TELEGRAM_CHAT_ID=... node watchdog.mjs
 *
 * Optional environment:
 *   TELEGRAM_HEARTBEAT     explicit path to heartbeat.json
 *   OPENCODE_TG_STATE      state root (default: ~/.cache/opencode-telegram-notify)
 *   WATCHDOG_STALE_MS      staleness threshold (default: 180000 = 3 minutes)
 *   WATCHDOG_LANG          alert language: en | ru | it | zh (default: ru)
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const STALE_MS = Number(process.env.WATCHDOG_STALE_MS ?? 180_000);
const LANG = (process.env.WATCHDOG_LANG ?? "ru").toLowerCase();

const MESSAGES = {
  en: {
    down: "⚠️ OpenCode Telegram bot is not responding.\nLast heartbeat: {age} ago.",
    up: "✅ OpenCode Telegram bot is back online.",
    missing: "⚠️ OpenCode Telegram bot has no heartbeat yet.\nThe host may not be running.",
  },
  ru: {
    down: "⚠️ Телеграм-бот OpenCode не отвечает.\nПоследний сигнал: {age} назад.",
    up: "✅ Телеграм-бот OpenCode снова на связи.",
    missing: "⚠️ У телеграм-бота OpenCode ещё нет сигнала.\nВозможно, хост не запущен.",
  },
  it: {
    down: "⚠️ Il bot Telegram di OpenCode non risponde.\nUltimo segnale: {age} fa.",
    up: "✅ Il bot Telegram di OpenCode è di nuovo online.",
    missing: "⚠️ Il bot Telegram di OpenCode non ha ancora segnali.\nL'host potrebbe non essere in esecuzione.",
  },
  zh: {
    down: "⚠️ OpenCode 的 Telegram 机器人无响应。\n最后心跳：{age} 前。",
    up: "✅ OpenCode 的 Telegram 机器人已恢复。",
    missing: "⚠️ OpenCode 的 Telegram 机器人还没有心跳。\n主机可能未运行。",
  },
};

function strings() {
  return MESSAGES[LANG] ?? MESSAGES.en;
}

function fmtAge(ms) {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "<1 min";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `${hours} h ${minutes % 60} min`;
}

function findHeartbeat() {
  if (process.env.TELEGRAM_HEARTBEAT) return process.env.TELEGRAM_HEARTBEAT;
  const root =
    process.env.OPENCODE_TG_STATE ?? path.join(os.homedir(), ".cache", "opencode-telegram-notify");
  try {
    for (const entry of fs.readdirSync(root)) {
      const candidate = path.join(root, entry, "heartbeat.json");
      if (fs.existsSync(candidate)) return candidate;
    }
  } catch {
    // no state directory yet
  }
  return undefined;
}

function readState(file) {
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function writeState(file, state) {
  try {
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state));
    fs.renameSync(tmp, file);
  } catch {
    // best effort
  }
}

async function send(token, chatId, text) {
  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      disable_notification: false,
      parse_mode: "HTML",
    }),
  });
  if (!response.ok) {
    throw new Error(`Telegram sendMessage failed: HTTP ${response.status}`);
  }
}

async function main() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    console.error("watchdog: TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are required");
    process.exit(2);
  }

  const heartbeat = findHeartbeat();
  const stateFile =
    heartbeat !== undefined
      ? path.join(path.dirname(heartbeat), "watchdog-state.json")
      : path.join(os.homedir(), ".cache", "opencode-telegram-notify", "watchdog-state.json");
  const state = readState(stateFile);

  let beat;
  if (heartbeat) {
    try {
      beat = JSON.parse(fs.readFileSync(heartbeat, "utf8"));
    } catch {
      beat = undefined;
    }
  }
  const age = typeof beat?.at === "number" ? Date.now() - beat.at : Number.POSITIVE_INFINITY;
  const t = strings();

  if (age > STALE_MS) {
    // One alert per hour until the host recovers.
    if (typeof state.alertedAt !== "number" || Date.now() - state.alertedAt > 3_600_000) {
      const text =
        age === Number.POSITIVE_INFINITY
          ? t.missing
          : t.down.replace("{age}", fmtAge(age));
      try {
        await send(token, chatId, text);
        state.alertedAt = Date.now();
      } catch (error) {
        console.error(`watchdog: ${String(error)}`);
      }
    }
    state.wasDown = true;
    writeState(stateFile, state);
    process.exit(0);
  }

  // Fresh heartbeat: announce recovery once after an alert.
  if (state.wasDown) {
    try {
      await send(token, chatId, t.up);
    } catch (error) {
      console.error(`watchdog: ${String(error)}`);
    }
    state.wasDown = false;
    state.alertedAt = undefined;
    writeState(stateFile, state);
  }
}

void main().catch((error) => {
  console.error(`watchdog: ${String(error)}`);
  process.exit(1);
});
