/**
 * Optional pinned "live status" card.
 *
 * One message in the bound chat is pinned and edited in place instead of
 * posting a new message for every lifecycle event: what is running right now,
 * what awaits a tap and today's spend. Opt-in from the status card, Settings
 * or `/live`; the message id lives in the shared runtime settings so reloads
 * and other activations reuse the same card. Only the interactive poller owner
 * edits it (other activations cannot process its buttons anyway).
 */

import type { AppContext } from "./context.ts";
import { escapeHtml, formatCost, formatElapsed, truncate } from "./format.ts";
import { t } from "./i18n/index.ts";
import { activeSessionIDs, listAllSessions, runningSessionView } from "./sessions.ts";
import {
  loadRuntimeSettings,
  updateRuntimeSettings,
  type RuntimeSettings,
} from "./settings.ts";
import type { V2SessionInfo } from "./types.ts";
import { TelegramError } from "./telegram.ts";

type LiveSettings = NonNullable<RuntimeSettings["live"]>;

const MIN_GAP_MS = 4_000;
/** Max top-level running rows shown on the card. */
const MAX_ROWS = 3;

let timer: ReturnType<typeof setTimeout> | undefined;
let lastEditAt = 0;
let activeRefresh: Promise<string | undefined> | undefined;

/**
 * Only a definitive "message not found" means the stored card is gone and a
 * fresh one should be posted. Rate limits, 5xx and network timeouts must not
 * create a second pinned card.
 */
function isMessageGone(error: unknown): boolean {
  if (!(error instanceof TelegramError)) return false;
  if (error.code !== 400) return false;
  return /message to edit not found|message not found|message_id_invalid|message identifier/i.test(
    error.message
  );
}

function liveSettings(ctx: AppContext): LiveSettings | undefined {
  return loadRuntimeSettings(ctx.lockDir).live;
}

function saveLive(ctx: AppContext, patch: Partial<LiveSettings>): LiveSettings {
  const next = { ...(liveSettings(ctx) ?? {}), ...patch };
  updateRuntimeSettings(ctx.lockDir, { live: next });
  return next;
}

export function liveEnabled(ctx: AppContext): boolean {
  return liveSettings(ctx)?.enabled === true;
}

function clock(now: number): string {
  const d = new Date(now);
  return [d.getHours(), d.getMinutes(), d.getSeconds()]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

function elapsedOf(
  lang: AppContext["config"]["language"],
  session: V2SessionInfo,
  now: number
): string {
  const busy = session.time?.busy ?? session.time?.updated ?? now;
  const idle = session.time?.idle ?? 0;
  // A finished session reports idle after busy: show the run duration.
  return formatElapsed((idle > busy ? idle : now) - busy, lang);
}

/** Build the card body. One session list call; never throws. */
async function liveBody(ctx: AppContext): Promise<string> {
  const lang = ctx.config.language;
  const lines = [t(lang, "liveTitle")];
  let sessions: V2SessionInfo[] = [];
  let top: V2SessionInfo[] = [];
  let subagents = 0;
  try {
    sessions = await listAllSessions(ctx);
    const active = await activeSessionIDs(ctx);
    const view = runningSessionView(sessions, active);
    const all = sessions.filter((session) => view.running.has(session.id));
    top = all
      .filter((session) => !session.parentID)
      .sort((a, b) => (a.time?.busy ?? 0) - (b.time?.busy ?? 0));
    subagents = all.filter((session) => session.parentID).length;
  } catch (error) {
    ctx.logError(`live status list failed: ${String(error)}`);
  }
  const now = Date.now();
  if (top.length > 0) {
    lines.push(
      t(lang, "liveRunning", {
        count: String(top.length),
        subs: subagents > 0 ? ` · 🌿 ${subagents}` : "",
      })
    );
    for (const session of top.slice(0, MAX_ROWS)) {
      lines.push(
        `▶ <b>${escapeHtml(truncate(session.title ?? session.id, 60))}</b> · ${elapsedOf(
          lang,
          session,
          now
        )}`
      );
    }
    if (top.length > MAX_ROWS) {
      lines.push(t(lang, "liveMore", { count: String(top.length - MAX_ROWS) }));
    }
  } else {
    lines.push(t(lang, "liveIdle"));
  }
  const permissions = ctx.pending.size;
  const questions = ctx.pendingForms.size;
  if (permissions > 0 || questions > 0) {
    lines.push(
      t(lang, "liveWaiting", {
        permissions: String(permissions),
        questions: String(questions),
      })
    );
  }
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  let cost = 0;
  let count = 0;
  for (const session of sessions) {
    if ((session.time?.updated ?? 0) < midnight.getTime()) continue;
    cost += Math.max(0, session.cost ?? 0);
    if (!session.parentID) count += 1;
  }
  lines.push(t(lang, "liveToday", { cost: formatCost(cost), sessions: String(count) }));
  const last = liveSettings(ctx)?.last;
  if (last) {
    lines.push(
      t(lang, last.ok ? "liveLastOk" : "liveLastFail", {
        title: escapeHtml(truncate(last.title ?? "—", 50)),
        time: clock(last.at),
      })
    );
  }
  lines.push(t(lang, "liveUpdated", { time: clock(now) }));
  return lines.join("\n");
}

/**
 * Edit the pinned card in place, or post and pin a fresh one when it is
 * missing (first enable, deleted by the owner, bot restarted). Returns a
 * localized error for the caller to show, or undefined on success.
 */
async function refreshLiveNow(ctx: AppContext): Promise<string | undefined> {
  if (!ctx.interactive) return undefined;
  const lang = ctx.config.language;
  const settings = liveSettings(ctx);
  if (!settings?.enabled) return undefined;
  const text = await liveBody(ctx);
  if (!ctx.interactive) return undefined;
  const buttons = [
    [
      { text: t(lang, "menuButton"), callback_data: "m:menu" },
      { text: t(lang, "menuStats"), callback_data: "m:stats" },
    ],
  ];
  lastEditAt = Date.now();
  if (settings.messageId !== undefined) {
    try {
      await ctx.telegram.editMessageText(settings.messageId, text, { buttons });
      return undefined;
    } catch (error) {
      if (!isMessageGone(error)) {
        // Transient failure (429/5xx/timeout): keep the stored message id and
        // try again on the next refresh instead of posting a duplicate card.
        ctx.logError(`live card edit failed: ${String(error)}`);
        return t(lang, "liveFailed", {
          error: escapeHtml(truncate(String(error), 160)),
        });
      }
      // The owner deleted the card; post a fresh one below.
      ctx.log(`live card missing, recreating: ${String(error)}`);
    }
  }
  try {
    const messageId = await ctx.telegram.sendMessage(text, { buttons });
    if (messageId === undefined) {
      return t(lang, "liveFailed", { error: "no message id" });
    }
    saveLive(ctx, { enabled: true, messageId });
    try {
      await ctx.telegram.pinChatMessage(messageId);
    } catch (error) {
      ctx.logError(`live card pin failed: ${String(error)}`);
      return t(lang, "liveFailed", {
        error: escapeHtml(truncate(String(error), 160)),
      });
    }
    return undefined;
  } catch (error) {
    ctx.logError(`live card send failed: ${String(error)}`);
    return t(lang, "liveFailed", {
      error: escapeHtml(truncate(String(error), 160)),
    });
  }
}

/**
 * Serialized wrapper: concurrent lifecycle events must not race to create a
 * card when none exists yet. Reuses the in-flight refresh when one is running.
 */
export function refreshLive(ctx: AppContext): Promise<string | undefined> {
  if (activeRefresh) return activeRefresh;
  const run = refreshLiveNow(ctx).finally(() => {
    if (activeRefresh === run) activeRefresh = undefined;
  });
  activeRefresh = run;
  return run;
}

/** Turn the live card on (idempotent). Returns a localized error, if any. */
export async function enableLive(ctx: AppContext): Promise<string | undefined> {
  saveLive(ctx, { enabled: true });
  return refreshLive(ctx);
}

/** Turn the live card off: unpin and delete the stored message. */
export async function disableLive(ctx: AppContext): Promise<void> {
  const settings = liveSettings(ctx);
  saveLive(ctx, { enabled: false });
  if (settings?.messageId !== undefined) {
    try {
      await ctx.telegram.unpinChatMessage(settings.messageId);
    } catch (error) {
      ctx.logError(`live card unpin failed: ${String(error)}`);
    }
    await ctx.telegram.deleteMessage(settings.messageId);
    saveLive(ctx, { messageId: undefined });
  }
}

/** Remember the latest completion for the "last" line and refresh the card. */
export function noteLiveCompletion(
  ctx: AppContext,
  sessionID: string,
  ok: boolean,
  title?: string
): void {
  if (!ctx.interactive || !liveEnabled(ctx)) return;
  const name = title ?? ctx.sessionTitles.get(sessionID);
  saveLive(ctx, {
    last: { ...(name ? { title: name } : {}), at: Date.now(), ok },
  });
  scheduleLiveUpdate(ctx);
}

/** Throttled refresh, called from the event router for lifecycle events. */
export function scheduleLiveUpdate(ctx: AppContext): void {
  if (!ctx.interactive || timer !== undefined) return;
  if (!liveEnabled(ctx)) return;
  const wait = Math.max(0, MIN_GAP_MS - (Date.now() - lastEditAt));
  timer = setTimeout(() => {
    timer = undefined;
    void refreshLive(ctx).catch((error) =>
      ctx.logError(`live status failed: ${String(error)}`)
    );
  }, wait);
  (timer as unknown as { unref?: () => void }).unref?.();
}

/** @internal test hook: let the next scheduled refresh run immediately. */
export function resetLiveThrottle(): void {
  lastEditAt = 0;
}
