/**
 * opencode-telegram-notify — event router.
 *
 * Maps opencode v2 events to Telegram notifications:
 *   permission.asked            → 🔐 message + tap-only buttons
 *   permission.replied          → close the notification ("answered")
 *   form.created                → ❓ question: tap buttons for one choice field
 *                                 (answer via form/question reply, skip via
 *                                 form cancel/question reject),
 *                                 notify-only otherwise
 *   form.replied / cancelled    → close the question message
 *   session.execution.succeeded → ✅ completed (debounced)
 *   session.execution.failed    → ❌ failed
 *   session.execution.interrupted → ⏹ cancelled
 *
 * Contract guardrails implemented here:
 *   - ownership gate (global stream; only sessions of this root are handled);
 *   - process-level seen-event set (multi-activation dedupe, Symbol.for id);
 *   - idle debounce (activity cancels the notification);
 *   - subagent sessions (parentID) never produce lifecycle notifications.
 */

import { resolve as resolvePath } from "node:path";
import {
  MAX_SENT,
  countArtifacts,
  countLinkedArtifacts,
  sendArtifacts,
  sendLinkedArtifacts,
} from "./artifacts.ts";
import { checkDailyBudget, checkDailyThresholds, checkSessionBudget } from "./budget.ts";
import { notificationButtons, questionButtons, replyButton } from "./buttons.ts";
import type { Language } from "./config.ts";
import {
  type AppContext,
  type ChoiceFieldType,
  type FormChoice,
  hasQuestionReplySurface,
  hasQuestionSkipSurface,
  isSessionOwnedID,
  listPendingQuestions,
  sessionInfo,
  trimMap,
  trimSet,
} from "./context.ts";
import * as fmt from "./format.ts";
import { decisionLabel, t } from "./i18n/index.ts";
import { answeredViaTelegram } from "./answerlog.ts";
import { rememberReplyTarget } from "./msgmap.ts";
import { collectStats, dirKey, lastAssistantContent, localMidnight, sessionDiff } from "./sessions.ts";
import { markdownPreview } from "./markdown.ts";
import { canSpeak, sendSpokenAnswer } from "./tts.ts";
import { noteLiveCompletion, scheduleLiveUpdate } from "./live.ts";
import {
  localDayKey,
  mutedBy,
  projectMuteKey,
  quietActive,
  recordDaily,
  sessionMuteKey,
} from "./settings.ts";
import type { InlineButton } from "./telegram.ts";
import type {
  ExecutionData,
  FormCancelledData,
  FormCreatedData,
  FormRepliedData,
  PermissionAskedData,
  PermissionRepliedData,
  SessionAgentSelectedData,
  SessionCreatedData,
  SessionDeletedData,
  V2EventEnvelope,
  V2MessagePart,
} from "./types.ts";

const SEEN_SYMBOL = Symbol.for("opencode-telegram-notify/seen-events");
const SEEN_MAX = 2000;
/** Maximum sessions inspected in a parentID chain, including the start. */
const MAX_PARENT_NODES = 8;

/** Process-level seen-event registry; survives plugin reloads in one process. */
function seenSet(): Set<string> {
  const store = globalThis as unknown as Record<symbol, Set<string>>;
  let set = store[SEEN_SYMBOL];
  if (!set) {
    set = new Set<string>();
    store[SEEN_SYMBOL] = set;
  }
  return set;
}

const seen = seenSet();

/**
 * Normalize either a wrapped FormCreatedData (event payload shape) or a bare
 * pending question (question.list item shape) into notify input, or undefined
 * when the shape is not a recognizable question.
 */
function toFormCreatedData(raw: unknown): FormCreatedData | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const item = raw as {
    form?: { id?: unknown; sessionID?: unknown; title?: unknown; fields?: unknown };
    id?: unknown;
    sessionID?: unknown;
    title?: unknown;
    fields?: unknown;
  };
  if (typeof item.form?.id === "string") return raw as FormCreatedData;
  if (typeof item.id === "string" && typeof item.sessionID === "string") {
    return {
      form: {
        id: item.id,
        sessionID: item.sessionID,
        title: typeof item.title === "string" ? item.title : "",
        fields: Array.isArray(item.fields)
          ? (item.fields as FormCreatedData["form"]["fields"])
          : [],
      },
    };
  }
  return undefined;
}

/** @internal clear the process-level dedupe set (test hook). */
export function resetProcessEventDedupe(): void {
  seen.clear();
}

/** Activity markers — any of these cancels a pending idle notification. */
const ACTIVITY_TYPES = new Set([
  "session.execution.started",
  "session.step.started",
  "session.tool.called",
  "session.tool.input.started",
  "session.tool.input.ended",
  "session.tool.progress",
  "session.tool.success",
  "session.tool.failed",
  "session.text.delta",
  "session.reasoning.delta",
  "session.inbox.enqueued",
]);

interface RouterState {
  /** sessionID -> timeout handle for the debounced completion notification. */
  idleTimers: Map<string, ReturnType<typeof setTimeout>>;
  /** sessionID -> timestamp of the last completion notification (cooldown). */
  idleSentAt: Map<string, number>;
}

/** Events whose data carries a sessionID at the top level. */
function dataSessionID(data: unknown): string | undefined {
  if (!data || typeof data !== "object") return undefined;
  const sid = (data as { sessionID?: unknown }).sessionID;
  return typeof sid === "string" ? sid : undefined;
}

function permissionButtons(lang: Language): InlineButton[][] {
  return [
    [
      { text: t(lang, "answerOnce"), callback_data: "allow" },
      { text: t(lang, "answerReject"), callback_data: "reject" },
    ],
    [{ text: t(lang, "answerAlways"), callback_data: "always" }],
  ];
}

/** Under a completion/failure message: arm a reply to that session. */


export interface RouterOptions {
  /** Tests and the app call recover() when this instance owns the poller. */
  autoRecover?: boolean;
}

export function createRouter(
  ctx: AppContext,
  options: RouterOptions = {}
): {
  handle: (envelope: V2EventEnvelope) => Promise<void>;
  dispose: () => void;
  recover: () => Promise<void>;
} {
  const state: RouterState = { idleTimers: new Map(), idleSentAt: new Map() };

  const cfg = ctx.config;
  const canTap = () => cfg.interactions && ctx.interactive;
  // Lowercased once: matching happens on every notify-worthy event. Empty
  // needles are dropped because `"".includes("")` would mute everything.
  const ignoreTitles = cfg.ignore.titles
    .map((needle) => needle.toLowerCase())
    .filter((needle) => needle !== "");
  const ignoreAgents = cfg.ignore.agents
    .map((needle) => needle.toLowerCase())
    .filter((needle) => needle !== "");
  const ignoreActive = ignoreTitles.length > 0 || ignoreAgents.length > 0;
  const fctx = {
    language: cfg.language,
    hideCommands: cfg.hideCommands,
    maxBody: cfg.maxMessageChars,
    project: ctx.project,
    sessionTitle: (sessionID: string) => ctx.sessionTitles.get(sessionID),
  };

  /** Ownership gate — exactly one instance per root handles an event. */
  function owns(envelope: V2EventEnvelope): boolean {
    const dir = envelope.location?.directory;
    if (dir) {
      const resolved = resolvePath(dir);
      const sid = dataSessionID(envelope.data) ?? formSessionID(envelope.data);
      if (sid) {
        ctx.sessionDirs.set(sid, resolved);
        trimMap(ctx.sessionDirs);
      }
      return resolved === ctx.root;
    }
    const sid = dataSessionID(envelope.data) ?? formSessionID(envelope.data);
    if (!sid) return false; // unattributable → skip
    const attributed = ctx.sessionDirs.get(sid);
    return attributed === ctx.root;
  }

  /** Why this session is ignored, or undefined when it should notify. */
  function ignoredReason(sessionID: string): string | undefined {
    const title = ctx.sessionTitles.get(sessionID);
    if (title) {
      const haystack = title.toLowerCase();
      const hit = ignoreTitles.find((needle) => haystack.includes(needle));
      if (hit) return `title "${title}" matches "${hit}"`;
    }
    const agent = ctx.sessionAgents.get(sessionID);
    if (agent && ignoreAgents.includes(agent.toLowerCase())) return `agent "${agent}" is ignored`;
    return undefined;
  }

  /**
   * Whether a `session.get` is worth one round trip: only when a configured
   * selector is still missing and this session was never looked up. A host that
   * reports no agent leaves the cache empty forever, so the attempt itself has
   * to be remembered.
   */
  function needsLookup(sessionID: string): boolean {
    if (ctx.sessionLookups.has(sessionID) || !ctx.client.session?.get) return false;
    return (
      (ignoreTitles.length > 0 && !ctx.sessionTitles.has(sessionID)) ||
      (ignoreAgents.length > 0 && !ctx.sessionAgents.has(sessionID))
    );
  }

  /** Match one session's own title/agent, resolving it once when needed. */
  async function ignoredSessionReason(sessionID: string): Promise<string | undefined> {
    let reason = ignoredReason(sessionID);
    if (reason === undefined && needsLookup(sessionID)) {
      await sessionInfo(ctx, sessionID);
      reason = ignoredReason(sessionID);
    }
    return reason;
  }

  /** Resolve whether this session is a subagent; null/undefined means no. */
  async function isSubagent(sessionID: string): Promise<boolean> {
    const parent = ctx.sessionParents.get(sessionID);
    if (parent !== undefined) return parent !== null;
    if (!ctx.client.session?.get || ctx.sessionLookups.has(sessionID)) return false;
    await sessionInfo(ctx, sessionID);
    return typeof ctx.sessionParents.get(sessionID) === "string";
  }

  /**
   * Session-level mute for background/automation runs.
   *
   * A muted session produces no completion, failure, permission or question
   * message, so the chat stays quiet while nobody is at the terminal. Titles
   * match as case-insensitive substrings (hosts append suffixes), agents as
   * case-insensitive exact names.
   *
   * Muting only suppresses the message: the permission or question itself is
   * untouched, so the run behaves exactly as if the plugin were not installed.
   *
   * Rules are inherited through `parentID`: a subagent of a muted run is muted
   * too, even when its own title/agent does not match. The caches are filled by
   * `session.created`; a session that started before the plugin (re)loaded is
   * resolved through `session.get` on its first event, and the successful
   * lookup is remembered so a host that reports no agent does not get asked
   * again for every later event.
   */
  async function muted(sessionID: string | undefined, allowQuiet = true): Promise<boolean> {
    if (!sessionID) return false;
    // Quiet hours silence lifecycle traffic but never permissions/questions:
    // those need a decision or the agent stays blocked until morning.
    if (allowQuiet && quietActive(ctx.lockDir)) {
      ctx.log(`session ${sessionID} quiet hours`);
      return true;
    }
    // Chat-level "mute 1h/3h/until morning" applies even when no ignore rules
    // are configured. The directory key lets a project mute cover new sessions.
    const dir = ctx.sessionDirs.get(sessionID);
    const keys = [sessionMuteKey(sessionID)];
    if (dir) keys.push(projectMuteKey(dirKey(dir)));
    const until = mutedBy(ctx.lockDir, keys);
    if (until !== undefined) {
      ctx.log(`session ${sessionID} muted until ${new Date(until).toISOString()}`);
      return true;
    }
    if (!ignoreActive) return false;
    const visited = new Set<string>();
    let current: string | null | undefined = sessionID;
    for (let depth = 0; current && depth < MAX_PARENT_NODES; depth++) {
      if (visited.has(current)) break;
      visited.add(current);
      const reason = await ignoredSessionReason(current);
      if (reason !== undefined) {
        const via = current === sessionID ? "" : ` via parent ${current}`;
        ctx.log(`ignoring session ${sessionID}${via}: ${reason}`);
        return true;
      }
      current = ctx.sessionParents.get(current);
    }
    return false;
  }

  function formSessionID(data: unknown): string | undefined {
    if (!data || typeof data !== "object") return undefined;
    const form = (data as { form?: { sessionID?: unknown } }).form?.sessionID;
    return typeof form === "string"
      ? form
      : ((data as { sessionID?: unknown }).sessionID as string | undefined);
  }

  function markSeen(id: string): boolean {
    if (seen.has(id)) return false;
    if (seen.size >= SEEN_MAX) {
      const oldest = seen.values().next().value;
      if (oldest !== undefined) seen.delete(oldest);
    }
    seen.add(id);
    return true;
  }

  function cancelIdle(sessionID: string): void {
    const t = state.idleTimers.get(sessionID);
    if (t === undefined) return;
    clearTimeout(t);
    state.idleTimers.delete(sessionID);
  }

  async function notifyPermission(data: unknown): Promise<void> {
    if (ctx.silenced || !cfg.events.permission) return;
    const req = data as PermissionAskedData;
    if (!req || typeof req.id !== "string") return;
    if (ctx.permMsgs.has(req.id)) return;
    if (await muted(req.sessionID, false)) return;
    // /stop may have run while the mute lookup was in flight.
    if (ctx.silenced) return;
    // Register before the network call so a fast reply/restart cannot race a
    // duplicate notification; -1 means "send in flight / not tap-answerable".
    ctx.permMsgs.set(req.id, -1);
    const buttons = canTap() ? permissionButtons(cfg.language) : undefined;
    const body = fmt.formatPermission(req, fctx, buttons ? "buttons" : "plain");
    try {
      const messageId = await ctx.telegram.sendMessage(body, { buttons });
      ctx.permMsgs.set(req.id, messageId ?? -1);
      if (messageId !== undefined && buttons) {
        ctx.pending.set(messageId, {
          sessionID: req.sessionID,
          requestID: req.id,
          action: req.action,
        });
        trimMap(ctx.pending);
      }
      trimMap(ctx.permMsgs);
    } catch (error) {
      // Drop the marker so a host that redelivers the event can send again.
      ctx.permMsgs.delete(req.id);
      ctx.logError(`permission notify failed: ${String(error)}`);
    }
  }

  async function closePermission(data: unknown): Promise<void> {
    const reply = data as PermissionRepliedData;
    if (!reply || typeof reply.requestID !== "string") return;
    const messageId = ctx.permMsgs.get(reply.requestID);
    if (messageId === undefined) return;
    ctx.permMsgs.delete(reply.requestID);
    if (messageId < 0) return;
    ctx.pending.delete(messageId);
    try {
      const text =
        reply.reply === "reject"
          ? t(cfg.language, "doneRejected")
          : t(cfg.language, "doneAllowed", {
              decision: decisionLabel(cfg.language, reply.reply ?? "once"),
            });
      await ctx.telegram.editMessageText(messageId, fmt.escapeHtml(text));
    } catch (error) {
      ctx.logError(`permission close edit failed: ${String(error)}`);
    }
  }

  /**
   * The tap-answerable surface covers one choice field with a handful of
   * options. String fields send the selected value; multiselect fields toggle
   * options and send the selected values. Everything else stays notify-only.
   */
  function singleQuestionChoices(
    form: FormCreatedData["form"]
  ): {
    fieldKey: string;
    fieldType: ChoiceFieldType;
    choices: FormChoice[];
    minItems?: number;
    maxItems?: number;
  } | undefined {
    const fields = form.fields ?? [];
    if (fields.length !== 1) return undefined;
    const field = fields[0];
    const options = field?.options ?? [];
    if (!field || (field.type !== "string" && field.type !== "multiselect")) return undefined;
    if (field.type === "multiselect") {
      if (options.length < 2 || options.length > 8) return undefined;
      if ((field.minItems ?? 0) > options.length) return undefined;
    } else if (options.length < 2 || options.length > 5) {
      return undefined;
    }
    return {
      fieldKey: field.key,
      fieldType: field.type,
      choices: options.map((o) => ({ value: o.value, label: o.label || o.value })),
      minItems: field.minItems,
      maxItems: field.maxItems,
    };
  }

  function questionButtonsFor(
    choices: FormChoice[],
    withSkip: boolean,
    multi = false
  ): InlineButton[][] {
    return questionButtons(cfg.language, choices, withSkip, {
      multi,
      selected: new Set<string>(),
    });
  }

  async function notifyQuestion(data: unknown): Promise<void> {
    if (ctx.silenced || !cfg.events.question) return;
    const created = data as FormCreatedData;
    const form = created?.form;
    if (!form || typeof form.id !== "string") return;
    if (ctx.formMsgs.has(form.id)) return; // already notified (restart recovery dedupe)
    // Reserve the id before the first await: a live form.created racing the
    // recovery startup window must not pass the check above and send twice.
    ctx.formMsgs.set(form.id, -1);
    const sessionOwned = isSessionOwnedID(form.sessionID);
    // MCP elicitation forms use the `"global"` sentinel; there is no session
    // to mute, and session.get would reject the non-`ses` ID.
    if (sessionOwned && (await muted(form.sessionID, false))) {
      ctx.formMsgs.delete(form.id);
      return;
    }
    // /stop may have run while the mute lookup was in flight.
    if (ctx.silenced) {
      ctx.formMsgs.delete(form.id);
      return;
    }
    const question = singleQuestionChoices(form);
    const hasSurface = hasQuestionReplySurface(ctx);
    const buttons =
      question && sessionOwned && canTap() && hasSurface
        ? questionButtonsFor(
            question.choices,
            hasQuestionSkipSurface(ctx),
            question.fieldType === "multiselect"
          )
        : undefined;
    if (question && !sessionOwned) {
      ctx.log(
        `question form ${form.id} is not session-owned (${form.sessionID}), sending notify-only`
      );
    } else if (question && canTap() && !hasSurface) {
      ctx.log(`question surface not available for form ${form.id}, sending notify-only`);
    }
    const body = fmt.formatQuestion(created, fctx, buttons ? "buttons" : "plain");
    if (question && buttons && question.fieldType === "multiselect") {
      ctx.log(`multiselect form ${form.id}: options toggle until Done`);
    }
    try {
      const messageId = await ctx.telegram.sendMessage(body, buttons ? { buttons } : {});
      ctx.formMsgs.set(form.id, messageId ?? -1);
      if (question && buttons && messageId !== undefined) {
        ctx.pendingForms.set(messageId, {
          formID: form.id,
          sessionID: form.sessionID,
          fieldKey: question.fieldKey,
          fieldType: question.fieldType,
          options: question.choices,
          selected: question.fieldType === "multiselect" ? new Set<string>() : undefined,
          minItems: question.minItems,
          maxItems: question.maxItems,
          text: body,
          skip: hasQuestionSkipSurface(ctx),
        });
        trimMap(ctx.pendingForms);
      }
      trimMap(ctx.formMsgs);
    } catch (error) {
      // Drop the marker so a host that redelivers the event can send again.
      ctx.formMsgs.delete(form.id);
      ctx.logError(`question notify failed: ${String(error)}`);
    }
  }

  async function closeQuestion(data: unknown, cancelled: boolean): Promise<void> {
    const id = cancelled
      ? (data as FormCancelledData | undefined)?.id
      : (data as FormRepliedData | undefined)?.id;
    if (typeof id !== "string") return;
    const messageId = ctx.formMsgs.get(id);
    if (messageId === undefined || messageId < 0) {
      ctx.formMsgs.delete(id);
      return;
    }
    ctx.formMsgs.delete(id);
    ctx.pendingForms.delete(messageId);
    // A tap in the chat answers through the poller, which records the fact and
    // writes the final text ("answered via Telegram" / "skipped") itself. This
    // close event can arrive from another activation, so leave that text alone.
    if (answeredViaTelegram(ctx, id)) return;
    try {
      const text = cancelled
        ? t(cfg.language, "doneCancelled")
        : t(cfg.language, "doneAnsweredElsewhere");
      await ctx.telegram.editMessageText(messageId, `<b>${fmt.escapeHtml(text)}</b>`);
    } catch (error) {
      ctx.logError(`question close edit failed: ${String(error)}`);
    }
  }

  function scheduleIdle(sessionID: string): void {
    if (ctx.silenced || !cfg.events.idle) return;
    if (typeof ctx.sessionParents.get(sessionID) === "string") return; // subagent noise
    cancelIdle(sessionID);
    // The timer stays in the map until it finishes, so cancelIdle() during one
    // of the awaits below invalidates the pending send instead of losing the
    // handle and letting a stale (or duplicate) completion through.
    let handle: ReturnType<typeof setTimeout> | undefined;
    const current = () => handle !== undefined && state.idleTimers.get(sessionID) === handle;
    handle = setTimeout(async () => {
      try {
        if (!current()) return;
        // Settings can change while the timer is pending (/stop).
        if (ctx.silenced || !cfg.events.idle) return;
        // A rename or agent switch inside the debounce window must not leak a
        // notification for a session that is ignored now.
        if (await muted(sessionID)) return;
        if (!current()) return;
        // Interactive sessions pause often; at most one completion notification
        // per idleCooldownMs, so conversational pauses do not spam the chat.
        const last = state.idleSentAt.get(sessionID) ?? 0;
        if (Date.now() - last < cfg.idleCooldownMs) return;
        // One lookup warms the title cache (header "Session: …") and, when the
        // host reports them, the cumulative cost/token counters for the usage
        // line; the project name stays as the fallback header.
        const info = await sessionInfo(ctx, sessionID);
        // A new run (or a mute) landed during the lookup: drop this one.
        if (!current()) return;
        // The lookup may have discovered a parentID for a cold subagent.
        if (await isSubagent(sessionID)) return;
        // A rename or agent switch may also have landed during that lookup.
        if (await muted(sessionID)) return;
        // /stop or a newer run may have landed during the mute lookup too.
        if (!current() || ctx.silenced) return;
        state.idleSentAt.set(sessionID, Date.now());
        trimMap(state.idleSentAt);
        // Diff of the newest turn (best-effort: a host without the surface
        // simply omits it).
        const diffs = await sessionDiff(ctx, sessionID);
        if (!current()) return;
        const diffLine = fmt.formatDiffSummary(cfg.language, diffs);
        // First lines of the actual answer: the chat shows the gist without
        // an extra tap, the full text stays a button away.
        const content = await lastAssistantContent(ctx, sessionID);
        const answer = content.text;
        const preview = answer
          ? markdownPreview(answer, 320, cfg.language)
          : "";
        const body = [
          fmt.formatCompleted(sessionID, fctx, cfg.events.usage ? info : undefined),
          preview ? `<blockquote>${preview}</blockquote>` : "",
        ]
          .concat(diffLine ? [diffLine] : [])
          .filter((line) => line !== "")
          .join("\n");
        void ctx.telegram
          .sendMessage(fmt.truncateHtml(body, cfg.maxMessageChars), {
            buttons: notificationButtons(cfg.language, sessionID, {
              artifacts:
                countArtifacts(content.artifacts) + countLinkedArtifacts(answer ?? "") > 0,
              speak: canSpeak(ctx),
            }),
          })
          .then((messageId) => rememberReplyTarget(ctx, messageId, sessionID))
          .catch((error) => ctx.logError(`completed notify failed: ${String(error)}`));
        if (info?.cost !== undefined && info.cost > 0) {
          const title = ctx.sessionTitles.get(sessionID) ?? sessionID;
          void checkSessionBudget(ctx, sessionID, info.cost, title).catch((error) =>
            ctx.logError(`session budget check failed: ${String(error)}`)
          );
        }
        void collectStats(ctx, localMidnight())
          .then((snapshot) => {
            // Lifetime totals keep rising even if a session is deleted later.
            recordDaily(ctx.lockDir, localDayKey(), snapshot.cost, snapshot.sessions);
            if (cfg.budget.dailyUsd <= 0) return;
            const elapsed = Math.max(1, Date.now() - localMidnight());
            const projected = (snapshot.cost / elapsed) * 86_400_000;
            return Promise.all([
              checkDailyBudget(ctx, snapshot.cost),
              checkDailyThresholds(ctx, snapshot.cost, projected),
            ]);
          })
          .catch((error) => ctx.logError(`daily budget check failed: ${String(error)}`));
        if (cfg.artifacts) {
          void (async () => {
            const sent = await sendArtifacts(ctx, sessionID, content.artifacts);
            if (answer && sent < MAX_SENT) {
              await sendLinkedArtifacts(ctx, sessionID, answer, {
                limit: MAX_SENT - sent,
              });
            }
          })().catch((error) => ctx.logError(`artifacts failed: ${String(error)}`));
        }
        // Auto-speech: opt-in, never blocks the completion message.
        if (cfg.tts.enabled && cfg.tts.auto && answer && canSpeak(ctx)) {
          void sendSpokenAnswer(ctx, sessionID, answer).catch((error) =>
            ctx.logError(`auto speech failed: ${String(error)}`)
          );
        }
      } catch (error) {
        ctx.logError(`completed notify failed: ${String(error)}`);
      } finally {
        if (current()) state.idleTimers.delete(sessionID);
      }
    }, cfg.idleDebounceMs);
    // Never keep a server process alive only because a completion notification
    // is pending (matters for plugin hosts without a dispose chain, i.e. v1).
    (handle as unknown as { unref?: () => void }).unref?.();
    state.idleTimers.set(sessionID, handle);
  }

  async function handle(envelope: V2EventEnvelope): Promise<void> {
    if (!owns(envelope)) return;
    if (!markSeen(envelope.id)) return;

    const type = envelope.type;
    const data = envelope.data;
    // The pinned live card follows lifecycle events (not text/tool deltas).
    if (!ACTIVITY_TYPES.has(type) || type === "session.execution.started") {
      scheduleLiveUpdate(ctx);
    }
    if (ACTIVITY_TYPES.has(type)) {
      const sid = dataSessionID(data);
      if (sid) cancelIdle(sid);
      return;
    }
    try {
      switch (type) {
        case "session.created": {
          const d = data as SessionCreatedData;
          if (d?.sessionID) {
            // Only an explicit parentID is authoritative here. A sparse title
            // update (v1 maps session.updated to session.created) must not
            // downgrade a known child; a successful session.get settles the
            // top-level case with null.
            if (d.parentID) {
              ctx.sessionParents.set(d.sessionID, d.parentID);
              trimMap(ctx.sessionParents);
            }
            const title = d.title ?? d.slug;
            if (title) {
              ctx.sessionTitles.set(d.sessionID, title);
              trimMap(ctx.sessionTitles);
            }
            if (d.agent) {
              ctx.sessionAgents.set(d.sessionID, d.agent);
              trimMap(ctx.sessionAgents);
            }
          }
          return;
        }
        case "session.renamed": {
          const d = data as { sessionID: string; title?: string };
          if (d?.sessionID && d.title) {
            ctx.sessionTitles.set(d.sessionID, d.title);
            trimMap(ctx.sessionTitles);
          }
          return;
        }
        case "session.agent.selected": {
          const d = data as SessionAgentSelectedData;
          if (typeof d?.sessionID !== "string") return;
          if (typeof d.agent === "string" && d.agent !== "") {
            ctx.sessionAgents.set(d.sessionID, d.agent);
            trimMap(ctx.sessionAgents);
          } else {
            // Agent-less switch: drop the stale value and allow one fresh
            // lookup instead of keeping the old agent forever.
            ctx.sessionAgents.delete(d.sessionID);
            ctx.sessionLookups.delete(d.sessionID);
          }
          return;
        }
        case "session.deleted": {
          const d = data as SessionDeletedData;
          const sid = typeof d?.sessionID === "string" ? d.sessionID : undefined;
          if (!sid) return;
          cancelIdle(sid);
          state.idleSentAt.delete(sid);
          ctx.sessionTitles.delete(sid);
          ctx.sessionAgents.delete(sid);
          // Keep the lookup marker so a surviving child does not retry
          // session.get for a deleted ancestor. Parent links are kept on both
          // sides too: they preserve subagent lifecycle suppression and let a
          // surviving grandchild reach a live muted grandparent. OpenCode
          // normally deletes children recursively.
          ctx.sessionLookups.add(sid);
          trimSet(ctx.sessionLookups);
          ctx.sessionDirs.delete(sid);
          // Drop the tap targets for this session's messages, so a late tap
          // cannot answer a request from a deleted session. Close bookkeeping
          // (permMsgs/formMsgs) stays: the maps are bounded, a late reply can
          // still edit the message, and redelivered events stay deduped.
          for (const [messageId, pending] of ctx.pending) {
            if (pending.sessionID === sid) ctx.pending.delete(messageId);
          }
          for (const [messageId, pending] of ctx.pendingForms) {
            if (pending.sessionID === sid) ctx.pendingForms.delete(messageId);
          }
          return;
        }
        case "permission.asked":
          return await notifyPermission(data);
        case "permission.replied":
          return await closePermission(data);
        case "form.created":
          return await notifyQuestion(data);
        case "form.replied":
          return await closeQuestion(data, false);
        case "form.cancelled":
          return await closeQuestion(data, true);
        case "session.execution.succeeded": {
          const d = data as ExecutionData;
          if (!d?.sessionID) return;
          // A new run supersedes a completion still inside its debounce window.
          // Cancel before any await so a slow mute lookup cannot let it fire.
          cancelIdle(d.sessionID);
          if (await muted(d.sessionID)) return;
          noteLiveCompletion(ctx, d.sessionID, true);
          scheduleIdle(d.sessionID);
          return;
        }
        case "session.execution.failed": {
          const d = data as ExecutionData;
          if (!d?.sessionID) return;
          // The run is over: a pending completion must not arrive after it,
          // even when failures are not announced or the session is muted.
          cancelIdle(d.sessionID);
          if (ctx.silenced || !cfg.events.error) return;
          if (await isSubagent(d.sessionID)) return; // subagent noise
          if (await muted(d.sessionID)) return;
          // /stop may have run while the mute lookup was in flight.
          if (ctx.silenced) return;
          noteLiveCompletion(ctx, d.sessionID, false);
          try {
            const messageId = await ctx.telegram.sendMessage(fmt.formatFailed(d.error, fctx), {
              buttons: notificationButtons(cfg.language, d.sessionID),
            });
            rememberReplyTarget(ctx, messageId, d.sessionID);
          } catch (error) {
            ctx.logError(`failed notify: ${String(error)}`);
          }
          return;
        }
        case "session.execution.interrupted": {
          const d = data as ExecutionData;
          if (!d?.sessionID) return;
          cancelIdle(d.sessionID);
          if (ctx.silenced || !cfg.events.error) return;
          if (await isSubagent(d.sessionID)) return; // subagent noise
          if (await muted(d.sessionID)) return;
          // /stop may have run while the mute lookup was in flight.
          if (ctx.silenced) return;
          noteLiveCompletion(ctx, d.sessionID, false);
          try {
            const messageId = await ctx.telegram.sendMessage(fmt.formatCancelled(d.sessionID, fctx), {
              silent: true,
              buttons: notificationButtons(cfg.language, d.sessionID),
            });
            rememberReplyTarget(ctx, messageId, d.sessionID);
          } catch (error) {
            ctx.logError(`cancelled notify: ${String(error)}`);
          }
          return;
        }
        default:
          return;
      }
    } catch (error) {
      ctx.logError(`handle ${type} failed: ${String(error)}`);
    }
  }

  function dispose(): void {
    for (const t of state.idleTimers.values()) clearTimeout(t);
    state.idleTimers.clear();
  }

  /** Restore tap-buttons for questions that were pending before a restart. */
  async function recoverPendingQuestions(): Promise<void> {
    if (ctx.silenced || !cfg.events.question || !ctx.interactive) return;
    try {
      for (const raw of await listPendingQuestions(ctx)) {
        const data = toFormCreatedData(raw);
        if (data) await notifyQuestion(data);
      }
    } catch (error) {
      ctx.logError(`question recovery failed: ${String(error)}`);
    }
  }

  if (options.autoRecover !== false) void recoverPendingQuestions();

  return { handle, dispose, recover: recoverPendingQuestions };
}
