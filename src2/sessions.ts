/**
 * opencode-telegram-notify — session/project helpers for the remote control
 * commands (/task, /last, /abort, /stats) and the daily digest.
 *
 * All of them go through the documented v2 client surface:
 *   - `session.list`   → recent sessions with cost/tokens/location
 *   - `session.create` → a session at another project location
 *   - `session.prompt` → admit a user prompt
 *   - `session.interrupt` → stop the running task
 *   - `session.context` → transcript for the last assistant reply
 *   - `project.list`   → known project directories (auto-discovery)
 */

import { basename } from "node:path";
import type { AppConfig } from "./config.ts";
import type { AppContext } from "./context.ts";
import { compactTokens, escapeHtml, formatCost, formatElapsed, truncate } from "./format.ts";
import { t } from "./i18n/index.ts";
import type { TokenUsageInfo, V2MessagePart, V2SessionInfo, V2SessionMessage } from "./types.ts";

/** Case/separator-insensitive directory key (Windows paths are messy). */
export function dirKey(directory: string): string {
  return directory
    .trim()
    .replace(/\\/g, "/")
    .replace(/\/+/g, "/")
    .replace(/\/$/, "")
    .toLowerCase();
}

/** Human label for a directory: its basename, falling back to the path. */
export function projectLabel(directory: string): string {
  const cleaned = directory.replace(/[\\/]+$/, "");
  return basename(cleaned.replace(/\\/g, "/")) || cleaned || directory;
}

export interface ProjectRef {
  directory: string;
  label: string;
  /** Configured alias, when the project came from `options.projects`. */
  alias?: string;
}

/** Configured aliases + auto-discovered projects + the current root. */
export async function listProjects(ctx: AppContext): Promise<ProjectRef[]> {
  const out = new Map<string, ProjectRef>();
  const add = (directory: string, alias?: string): void => {
    if (!directory) return;
    const key = dirKey(directory);
    if (out.has(key)) {
      if (alias && !out.get(key)?.alias) out.set(key, { ...out.get(key)!, alias });
      return;
    }
    out.set(key, { directory, label: alias ?? projectLabel(directory), alias });
  };

  add(ctx.root);
  for (const [alias, directory] of Object.entries(ctx.config.projects)) add(directory, alias);

  const list = ctx.client.project?.list;
  if (list) {
    try {
      const page = await list();
      const projects = Array.isArray(page) ? page : Array.isArray(page?.data) ? page.data : [];
      for (const project of projects) {
        if (typeof project?.canonical === "string") add(project.canonical);
      }
    } catch (error) {
      ctx.logError(`project.list failed: ${String(error)}`);
    }
  }

  return [...out.values()];
}

/**
 * Resolve a user-supplied project token: exact alias first, then directory
 * substring / basename match against known projects. Empty token = root.
 */
export async function resolveProject(
  ctx: AppContext,
  token: string | undefined
): Promise<ProjectRef | undefined> {
  let trimmed = (token ?? "").trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  if (trimmed === "") {
    return { directory: ctx.root, label: projectLabel(ctx.root) };
  }

  const key = trimmed.toLowerCase();
  const configured = ctx.config.projects[key];
  if (configured) {
    return { directory: configured, label: key, alias: key };
  }

  const projects = await listProjects(ctx);
  const normalizedToken = dirKey(trimmed);

  const byAlias = projects.find((p) => p.alias?.toLowerCase() === key);
  if (byAlias) return byAlias;

  const byPath = projects.find((p) => dirKey(p.directory) === normalizedToken);
  if (byPath) return byPath;

  const byLabel = projects.find((p) => p.label.toLowerCase() === key);
  if (byLabel) return byLabel;

  // Last resort: a substring of the directory path, e.g. "/task rusty-run".
  const bySubstring = projects.find((p) => dirKey(p.directory).includes(normalizedToken));
  return bySubstring;
}

/** Unwrap {data:[…]} / bare-array responses from the client. */
function unwrapArray<T>(page: { data?: T[] } | T[] | undefined): T[] {
  if (Array.isArray(page)) return page;
  if (Array.isArray(page?.data)) return page.data;
  return [];
}

export async function listSessions(ctx: AppContext, limit = 500): Promise<V2SessionInfo[]> {
  const list = ctx.client.session?.list;
  if (!list) return [];
  try {
    const page = await list({ limit, archived: false });
    return unwrapArray(page).filter((s): s is V2SessionInfo => typeof s?.id === "string");
  } catch (error) {
    ctx.logError(`session.list failed: ${String(error)}`);
    return [];
  }
}

/**
 * Sessions across every known project. A location-scoped host may only return
 * the current project for a plain `session.list`, so the list is widened with
 * one query per discovered directory and deduplicated by session id.
 */
export async function listAllSessions(ctx: AppContext, limit = 500): Promise<V2SessionInfo[]> {
  const map = new Map<string, V2SessionInfo>();
  const add = (items: V2SessionInfo[]): void => {
    for (const session of items) {
      if (typeof session?.id === "string") map.set(session.id, session);
    }
  };

  add(await listSessions(ctx, limit));

  const list = ctx.client.session?.list;
  if (!list) return [...map.values()];

  const covered = new Set(
    [...map.values()].map((s) => dirKey(s.location?.directory ?? s.directory ?? ""))
  );
  // A location-scoped host may return only a subset of the directories, so
  // sweep every known project that the first query did not cover. Sessions are
  // deduplicated by id, so repeated payloads are harmless.
  const projects = await listProjects(ctx);
  const pending = projects.filter((p) => !covered.has(dirKey(p.directory)));

  await Promise.allSettled(
    pending.map(async (project) => {
      try {
        const page = await list({ limit, archived: false, directory: project.directory });
        add(unwrapArray(page));
      } catch (error) {
        ctx.logError(`session.list failed for ${project.directory}: ${String(error)}`);
      }
    })
  );

  return [...map.values()];
}

/** Sessions whose agent is running right now (host-side, includes parents). */
export async function activeSessionIDs(ctx: AppContext): Promise<Set<string>> {
  const active = ctx.client.session?.active;
  if (!active) return new Set();
  try {
    const result = (await active({})) as
      | { data?: unknown }
      | Array<{ id?: string }>
      | Record<string, unknown>
      | undefined;
    const data =
      result && !Array.isArray(result) && typeof result === "object" && "data" in result
        ? (result as { data?: unknown }).data
        : result;
    if (Array.isArray(data)) {
      return new Set(
        data
          .map((item) => (item as { id?: unknown })?.id)
          .filter((id): id is string => typeof id === "string")
      );
    }
    if (data && typeof data === "object") {
      // The host returns a map {sessionID: {type: "running"}}.
      return new Set(
        Object.entries(data as Record<string, unknown>)
          .filter(([, value]) => (value as { type?: unknown })?.type !== "idle")
          .map(([id]) => id)
      );
    }
    return new Set();
  } catch (error) {
    ctx.logError(`session.active failed: ${String(error)}`);
    return new Set();
  }
}

/**
 * Effective running state, including subagents.
 *
 * A parent session that is waiting for a `task` tool has no busy timestamp of
 * its own: the host reports the child as running and the parent as idle. Every
 * "is this task still active?" decision must use the child as evidence,
 * otherwise `/running`, the abort picker and the progress message claim that
 * nothing is happening while the model is in fact waiting for a subagent.
 *
 * Active children whose parent is not in `sessions` (older than the list
 * window, another project, or already removed) are returned separately so the
 * UI can still show and stop them.
 */
export interface RunningSessionView {
  /** Active sessions plus parents kept alive by an active child. */
  running: Set<string>;
  /** Active children grouped by their parentID. */
  children: Map<string, V2SessionInfo[]>;
  /** Active children whose parent is not present in the scanned list. */
  orphans: V2SessionInfo[];
}

export function runningSessionView(
  sessions: V2SessionInfo[],
  active: Set<string>
): RunningSessionView {
  const byID = new Map<string, V2SessionInfo>();
  for (const session of sessions) {
    if (typeof session.id === "string") byID.set(session.id, session);
  }
  const running = new Set<string>();
  const children = new Map<string, V2SessionInfo[]>();
  const orphans: V2SessionInfo[] = [];
  for (const session of sessions) {
    if (typeof session.id !== "string") continue;
    const busy = session.time?.busy ?? 0;
    const idle = session.time?.idle ?? 0;
    if (!active.has(session.id) && !(busy > 0 && busy > idle)) continue;
    running.add(session.id);
    if (!session.parentID) continue;
    const list = children.get(session.parentID) ?? [];
    list.push(session);
    children.set(session.parentID, list);
    if (!byID.has(session.parentID)) orphans.push(session);
  }
  for (const parentID of children.keys()) {
    if (byID.has(parentID)) running.add(parentID);
  }
  return { running, children, orphans };
}

/** Sessions of one project, newest first. */
export function sessionsOf(sessions: V2SessionInfo[], directory: string): V2SessionInfo[] {
  const key = dirKey(directory);
  return sessions
    .filter((s) => dirKey(s.location?.directory ?? s.directory ?? "") === key)
    .sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0));
}

/** Newest top-level session of a project (subagents are skipped). */
export function latestSession(
  sessions: V2SessionInfo[],
  directory: string
): V2SessionInfo | undefined {
  return sessionsOf(sessions, directory).find((s) => !s.parentID);
}

/** Newest top-level session that is currently running (busy after idle). */
export function activeSession(
  sessions: V2SessionInfo[],
  directory: string,
  active?: Set<string>
): V2SessionInfo | undefined {
  const running = runningSessionView(sessions, active ?? new Set()).running;
  return sessionsOf(sessions, directory).find((s) => !s.parentID && running.has(s.id));
}

/** Last `assistant` message: its text and all its parts (for artifacts). */
export interface LastAssistantContent {
  text?: string;
  parts: V2MessagePart[];
  /** Sendable files/images of the newest turn, including tool outputs. */
  artifacts: V2MessagePart[];
}

/**
 * Collect sendable file/image parts from raw message content. OpenCode shows
 * tool-produced screenshots inline as `file` parts nested under
 * `tool.state.content`; some hosts also put attachments at the top level.
 */
export function extractFileParts(parts: unknown): V2MessagePart[] {
  const out: V2MessagePart[] = [];
  const seen = new Set<object>();
  const visit = (value: unknown, depth: number): void => {
    if (value === null || typeof value !== "object" || depth > 6) return;
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1);
      return;
    }
    if (seen.has(value)) return;
    seen.add(value);
    const obj = value as Record<string, unknown>;
    if (obj.type === "file" || obj.type === "image") {
      const raw =
        typeof obj.uri === "string"
          ? obj.uri
          : typeof obj.url === "string"
            ? obj.url
            : undefined;
      if (raw && raw !== "") out.push(value as V2MessagePart);
    }
    if (Array.isArray(obj.content)) visit(obj.content, depth + 1);
    if (obj.state && typeof obj.state === "object") {
      const state = obj.state as Record<string, unknown>;
      if (Array.isArray(state.content)) visit(state.content, depth + 1);
    }
    if (Array.isArray(obj.parts)) visit(obj.parts, depth + 1);
  };
  visit(parts, 0);
  return out;
}

/** Last `assistant` message of a session transcript, text and parts. */
export async function lastAssistantContent(
  ctx: AppContext,
  sessionID: string
): Promise<LastAssistantContent> {
  const read = ctx.client.session?.context;
  if (!read) return { parts: [], artifacts: [] };
  try {
    const page = await read({ sessionID });
    const messages = unwrapArray<V2SessionMessage>(page);
    let lastAssistant = -1;
    for (let i = messages.length - 1; i >= 0; i--) {
      const message = messages[i];
      if ((message?.type ?? message?.role) === "assistant") {
        lastAssistant = i;
        break;
      }
    }
    if (lastAssistant < 0) return { parts: [], artifacts: [] };
    const last = messages[lastAssistant]!;
    const parts = last.content ?? last.parts ?? [];
    let text: string | undefined;
    for (let j = parts.length - 1; j >= 0; j--) {
      const part = parts[j];
      if (part?.type === "text" && typeof part.text === "string" && part.text.trim() !== "") {
        text = part.text.trim();
        break;
      }
    }
    // Screenshots/files displayed in OpenCode during the newest turn live in
    // tool results (e.g. `read` image parts) as well as top-level message parts.
    let turnStart = lastAssistant;
    for (let i = messages.length - 1; i >= 0; i--) {
      const message = messages[i];
      if ((message?.type ?? message?.role) === "user") {
        turnStart = i + 1;
        break;
      }
    }
    if (turnStart > lastAssistant) turnStart = lastAssistant;
    const artifacts: V2MessagePart[] = [];
    const seen = new Set<string>();
    for (let i = turnStart; i < messages.length; i++) {
      const message = messages[i];
      if (!message || (message.type ?? message.role) !== "assistant") continue;
      for (const part of extractFileParts(message.content ?? message.parts ?? [])) {
        const raw = part.uri ?? part.url ?? "";
        if (!raw || seen.has(raw)) continue;
        seen.add(raw);
        artifacts.push(part);
      }
    }
    return { text, parts, artifacts };
  } catch (error) {
    ctx.logError(`session.context failed: ${String(error)}`);
    return { parts: [], artifacts: [] };
  }
}

/** Last `assistant` text part of a session transcript. */
export async function lastAssistantText(
  ctx: AppContext,
  sessionID: string
): Promise<string | undefined> {
  return (await lastAssistantContent(ctx, sessionID)).text;
}

export interface ContextEstimate {
  /** Rough token count: ~4 characters per token + per-message overhead. */
  tokens: number;
  messages: number;
  chars: number;
}

/**
 * Estimate how much of the context window the transcript occupies. Hosts do
 * not expose the exact prompt size, so this uses characters and is explicitly
 * approximate; it is only used for the meter and the auto-compact trigger.
 */
export async function estimateContext(
  ctx: AppContext,
  sessionID: string
): Promise<ContextEstimate | undefined> {
  const read = ctx.client.session?.context;
  if (!read) return undefined;
  try {
    const page = await read({ sessionID });
    const messages = unwrapArray<V2SessionMessage>(page);
    let chars = 0;
    for (const message of messages) {
      if (typeof message.text === "string") chars += message.text.length;
      const parts = message.content ?? message.parts ?? [];
      for (const part of parts) {
        if (typeof part?.text === "string") chars += part.text.length;
        else if (typeof part?.name === "string") chars += part.name.length + 24;
      }
    }
    return {
      tokens: Math.ceil(chars / 4) + messages.length * 12,
      messages: messages.length,
      chars,
    };
  } catch (error) {
    ctx.logError(`context estimate failed: ${String(error)}`);
    return undefined;
  }
}

/** Context limit of the model the session is currently using, when reported. */
export async function modelContextLimit(
  ctx: AppContext,
  sessionID: string
): Promise<number | undefined> {
  const get = ctx.client.session?.get;
  const list = ctx.client.model?.list;
  if (!get || !list) return undefined;
  try {
    const info = await get({ sessionID });
    const model = info?.model;
    if (!model?.id || !model.providerID) return undefined;
    const directory = info.location?.directory ?? info.directory;
    const page = await list({ directory, type: "chat" });
    const items = Array.isArray(page) ? page : Array.isArray(page?.data) ? page.data : [];
    const found = items.find(
      (item) => item.modelID === model.id && item.providerID === model.providerID
    );
    const limit = found?.limit?.context;
    return typeof limit === "number" && limit > 0 ? limit : undefined;
  } catch (error) {
    ctx.logError(`model limit lookup failed: ${String(error)}`);
    return undefined;
  }
}

/**
 * Render the whole transcript as Markdown for `/export` and the session
 * controls screen. Attachments keep their names so the file stays readable.
 */
export async function renderTranscript(
  ctx: AppContext,
  sessionID: string,
  title: string
): Promise<string | undefined> {
  const read = ctx.client.session?.context;
  if (!read) return undefined;
  try {
    const page = await read({ sessionID });
    const messages = unwrapArray<V2SessionMessage>(page);
    const lines = [
      `# ${title}`,
      "",
      `- Session: \`${sessionID}\``,
      `- Exported: ${new Date().toISOString()}`,
      "",
    ];
    for (const message of messages) {
      const role = (message.type ?? message.role ?? "message").toUpperCase();
      const when =
        typeof message.time?.created === "number"
          ? new Date(message.time.created).toISOString()
          : "";
      lines.push(`## ${role}${when ? ` · ${when}` : ""}`, "");
      if (typeof message.text === "string" && message.text.trim() !== "") {
        lines.push(message.text.trim(), "");
      }
      const parts = message.content ?? message.parts ?? [];
      for (const part of parts) {
        if (typeof part?.text === "string" && part.text.trim() !== "") {
          lines.push(part.text.trim(), "");
        } else if (typeof part?.name === "string" || typeof part?.filename === "string") {
          lines.push(`> Attachment: ${part.name ?? part.filename}`, "");
        }
      }
    }
    return lines.join("\n");
  } catch (error) {
    ctx.logError(`transcript export failed: ${String(error)}`);
    return undefined;
  }
}

/**
 * Newest assistant reply of a project. The most recent session may be busy
 * (only reasoning/tool parts committed, no final text yet), so a few recent
 * top-level sessions are checked newest-first.
 */
export async function lastReply(
  ctx: AppContext,
  sessions: V2SessionInfo[],
  directory: string,
  maxSessions = 3
): Promise<{ session: V2SessionInfo; text: string } | undefined> {
  const ordered = sessionsOf(sessions, directory)
    .filter((s) => !s.parentID)
    .slice(0, maxSessions);
  for (const session of ordered) {
    const text = await lastAssistantText(ctx, session.id);
    if (text) return { session, text };
  }
  return undefined;
}

/** Billed token sides, matching formatUsage: prompt = input + cache. */
function tokenSums(tokens: TokenUsageInfo | undefined): { input: number; output: number } {
  const input =
    Math.max(0, tokens?.input ?? 0) +
    Math.max(0, tokens?.cache?.read ?? 0) +
    Math.max(0, tokens?.cache?.write ?? 0);
  const output = Math.max(0, tokens?.output ?? 0) + Math.max(0, tokens?.reasoning ?? 0);
  return { input, output };
}

export interface StatsProject {
  label: string;
  cost: number;
  sessions: number;
  input: number;
  output: number;
}

export interface StatsBucket {
  label: string;
  cost: number;
  sessions: number;
}

export interface StatsSnapshot {
  /** Top-level sessions in the window. */
  sessions: number;
  cost: number;
  input: number;
  output: number;
  /** Prompt tokens served from the provider cache (already included in `input`). */
  cacheRead: number;
  /** Average and median lifetime of the top-level sessions in the window. */
  avgMs: number;
  medianMs: number;
  /** How many sessions had usable created/updated stamps. */
  durationCount: number;
  /** Top-level sessions longer than an hour in the window. */
  longCount: number;
  /** Lifetime totals over every session in scope, ignoring the window. */
  lifeCost: number;
  lifeSessions: number;
  projects: StatsProject[];
  /** Spend by model, most expensive first. */
  models: { label: string; cost: number; sessions: number }[];
  /** Spend by agent (`build`, `plan`, subagents are attributed to their own). */
  agents: { label: string; cost: number; sessions: number }[];
  /** Most expensive top-level sessions in the window. */
  top: { sessionID: string; title: string; project: string; cost: number }[];
}

/** Aggregate cost/tokens for sessions updated in `[since, until)`. */
export async function collectStats(
  ctx: AppContext,
  since: number,
  until = Number.POSITIVE_INFINITY,
  directory?: string
): Promise<StatsSnapshot> {
  const scope = directory ? dirKey(directory) : undefined;
  const all = await listAllSessions(ctx);
  const aliasByDir = new Map<string, string>();
  for (const [alias, directory] of Object.entries(ctx.config.projects)) {
    aliasByDir.set(dirKey(directory), alias);
  }

  const snapshot: StatsSnapshot = {
    sessions: 0,
    cost: 0,
    input: 0,
    output: 0,
    cacheRead: 0,
    avgMs: 0,
    medianMs: 0,
    durationCount: 0,
    longCount: 0,
    lifeCost: 0,
    lifeSessions: 0,
    projects: [],
    models: [],
    agents: [],
    top: [],
  };
  const byProject = new Map<string, StatsProject>();
  const byModel = new Map<string, { label: string; cost: number; sessions: number }>();
  const byAgent = new Map<string, { label: string; cost: number; sessions: number }>();
  const durations: number[] = [];
  const top: StatsSnapshot["top"] = [];

  for (const session of all) {
    const updated = session.time?.updated ?? 0;
    const directory = session.location?.directory ?? session.directory ?? ctx.root;
    const key = dirKey(directory);
    // Scope first: totals must describe the same set as the project lines.
    if (scope && key !== scope) continue;

    // Lifetime totals ignore the window entirely (used for "all time").
    snapshot.lifeCost += Math.max(0, session.cost ?? 0);
    if (!session.parentID) snapshot.lifeSessions += 1;

    if (updated < since || updated >= until) continue;
    const cost = Math.max(0, session.cost ?? 0);
    const tokens = tokenSums(session.tokens);
    snapshot.cost += cost;
    snapshot.input += tokens.input;
    snapshot.output += tokens.output;
    snapshot.cacheRead += Math.max(0, session.tokens?.cache?.read ?? 0);
    if (!session.parentID) {
      snapshot.sessions += 1;
      const created = session.time?.created ?? 0;
      if (created > 0 && updated >= created) {
        const duration = updated - created;
        durations.push(duration);
        if (duration > 3_600_000) snapshot.longCount += 1;
      }
    }

    const label = aliasByDir.get(key) ?? projectLabel(directory);
    const entry = byProject.get(key) ?? { label, cost: 0, sessions: 0, input: 0, output: 0 };
    entry.cost += cost;
    entry.input += tokens.input;
    entry.output += tokens.output;
    if (!session.parentID) entry.sessions += 1;
    byProject.set(key, entry);

    const modelLabel = session.model?.id ?? session.model?.providerID;
    if (modelLabel) {
      const model = byModel.get(modelLabel) ?? { label: modelLabel, cost: 0, sessions: 0 };
      model.cost += cost;
      if (!session.parentID) model.sessions += 1;
      byModel.set(modelLabel, model);
    }

    const agentLabel = session.agent;
    if (agentLabel) {
      const agent = byAgent.get(agentLabel) ?? { label: agentLabel, cost: 0, sessions: 0 };
      agent.cost += cost;
      if (!session.parentID) agent.sessions += 1;
      byAgent.set(agentLabel, agent);
    }

    if (!session.parentID && cost > 0) {
      top.push({
        sessionID: session.id,
        title: session.title ?? session.id,
        project: label,
        cost,
      });
    }
  }

  durations.sort((a, b) => a - b);
  snapshot.durationCount = durations.length;
  snapshot.avgMs =
    durations.length > 0
      ? durations.reduce((sum, value) => sum + value, 0) / durations.length
      : 0;
  snapshot.medianMs =
    durations.length > 0 ? durations[Math.floor(durations.length / 2)]! : 0;

  snapshot.projects = [...byProject.values()].sort(
    (a, b) => b.cost - a.cost || b.sessions - a.sessions
  );
  snapshot.models = [...byModel.values()]
    .sort((a, b) => b.cost - a.cost || b.sessions - a.sessions)
    .slice(0, 3);
  snapshot.agents = [...byAgent.values()]
    .sort((a, b) => b.cost - a.cost || b.sessions - a.sessions)
    .slice(0, 4);
  snapshot.top = top.sort((a, b) => b.cost - a.cost).slice(0, 3);
  return snapshot;
}

/** Per-day cost for the last `days` local calendar days, oldest first. */
export async function collectTimeline(
  ctx: AppContext,
  days = 7,
  directory?: string
): Promise<StatsBucket[]> {
  const all = await listAllSessions(ctx);
  const scope = directory ? dirKey(directory) : undefined;
  const now = new Date();
  const buckets: (StatsBucket & { key: string })[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
    buckets.push({
      key: `${day.getFullYear()}-${day.getMonth() + 1}-${day.getDate()}`,
      label: String(day.getDate()).padStart(2, "0"),
      cost: 0,
      sessions: 0,
    });
  }
  const indexByKey = new Map(buckets.map((bucket, index) => [bucket.key, index]));
  for (const session of all) {
    const updated = session.time?.updated ?? 0;
    if (updated <= 0) continue;
    const directory = session.location?.directory ?? session.directory ?? ctx.root;
    if (scope && dirKey(directory) !== scope) continue;
    const date = new Date(updated);
    const index = indexByKey.get(`${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`);
    if (index === undefined) continue;
    const bucket = buckets[index]!;
    bucket.cost += Math.max(0, session.cost ?? 0);
    if (!session.parentID) bucket.sessions += 1;
  }
  return buckets.map(({ label, cost, sessions }) => ({ label, cost, sessions }));
}

/** "▁▂▄▆█" sparkline for buckets (max → █). `maxOverride` shares a scale. */
export function sparkline(buckets: StatsBucket[], maxOverride?: number): string {
  const marks = ["▁", "▂", "▃", "▄", "▅", "▆", "▇", "█"];
  const max = maxOverride ?? Math.max(...buckets.map((bucket) => bucket.cost), 0);
  if (max <= 0) return "▁".repeat(Math.max(1, buckets.length));
  return buckets
    .map((bucket) => {
      const index = Math.min(marks.length - 1, Math.round((bucket.cost / max) * (marks.length - 1)));
      return marks[Math.max(0, index)];
    })
    .join("");
}

/** Hour-of-day cost/sessions for the last `days` days (24 buckets, 00 first). */
export async function collectHours(
  ctx: AppContext,
  days = 7,
  directory?: string
): Promise<StatsBucket[]> {
  const all = await listAllSessions(ctx);
  const scope = directory ? dirKey(directory) : undefined;
  const since = Date.now() - days * 86_400_000;
  const buckets: StatsBucket[] = Array.from({ length: 24 }, (_, hour) => ({
    label: String(hour).padStart(2, "0"),
    cost: 0,
    sessions: 0,
  }));
  for (const session of all) {
    const updated = session.time?.updated ?? 0;
    if (updated < since) continue;
    const directory = session.location?.directory ?? session.directory ?? ctx.root;
    if (scope && dirKey(directory) !== scope) continue;
    const hour = new Date(updated).getHours();
    const bucket = buckets[hour]!;
    bucket.cost += Math.max(0, session.cost ?? 0);
    if (!session.parentID) bucket.sessions += 1;
  }
  return buckets;
}

/** Semicolon-separated CSV (Excel-friendly in ru locales, with a BOM). */
export function statsCsv(snapshot: StatsSnapshot): string {
  const escape = (value: string): string =>
    /[;"\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
  const rows: string[][] = [["project", "sessions", "cost_usd", "input_tokens", "output_tokens"]];
  for (const project of snapshot.projects) {
    rows.push([
      project.label,
      String(project.sessions),
      project.cost.toFixed(4),
      String(project.input),
      String(project.output),
    ]);
  }
  rows.push([
    "TOTAL",
    String(snapshot.sessions),
    snapshot.cost.toFixed(4),
    String(snapshot.input),
    String(snapshot.output),
  ]);
  return `\uFEFF${rows.map((row) => row.map(escape).join(";")).join("\n")}\n`;
}

/** Proportional block bar, e.g. ███████░░░. */
function bar(value: number, max: number, width = 10): string {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) {
    return "░".repeat(width);
  }
  const filled = Math.max(value > 0 ? 1 : 0, Math.round((value / max) * width));
  return "█".repeat(Math.min(width, filled)) + "░".repeat(Math.max(0, width - filled));
}

export interface StatsOptions {
  /** Same-length window right before `snapshot`, for the trend line. */
  previous?: StatsSnapshot;
  /** Daily budget: `limit` in USD and what is `left` today. */
  budget?: { limit: number; left: number };
  /** Per-day spend for a sparkline (usually the last 7 days). */
  timeline?: StatsBucket[];
  /** Projected end-of-day spend (only for the "today" window). */
  forecast?: { projected: number; percent?: number };
  /** Hour-of-day spend (24 buckets) for the activity heat line. */
  hours?: StatsBucket[];
  /** All-time totals: stored history merged with what is visible now. */
  lifetime?: { cost: number; sessions: number };
}

/** Body shared by /stats and the daily/weekly digest. */
export function formatStats(
  snapshot: StatsSnapshot,
  lang: AppConfig["language"],
  header: string,
  options: StatsOptions = {}
): string {
  const lines = [`<b>${escapeHtml(header)}</b>`];
  if (snapshot.projects.length === 0) {
    lines.push(t(lang, "statsEmpty"));
    return lines.join("\n");
  }
  const average = snapshot.sessions > 0 ? snapshot.cost / snapshot.sessions : 0;
  lines.push(
    t(lang, "statsTotals", {
      sessions: String(snapshot.sessions),
      cost: formatCost(snapshot.cost),
      avg: formatCost(Number(average.toFixed(3))),
    })
  );
  lines.push(
    t(lang, "statsTokens", {
      input: compactTokens(snapshot.input),
      output: compactTokens(snapshot.output),
    })
  );
  if (snapshot.cacheRead > 0) {
    lines.push(t(lang, "statsCache", { cache: compactTokens(snapshot.cacheRead) }));
  }
  if (snapshot.durationCount > 0 && snapshot.avgMs > 0) {
    lines.push(
      t(lang, "statsDurations", {
        avg: formatElapsed(snapshot.avgMs, lang),
        median: formatElapsed(snapshot.medianMs, lang),
      })
    );
  }
  if (snapshot.longCount > 0) {
    lines.push(t(lang, "statsLong", { count: String(snapshot.longCount) }));
  }

  const previous = options.previous;
  if (previous && previous.cost > 0) {
    const diff = snapshot.cost - previous.cost;
    const percent = Math.round((Math.abs(diff) / previous.cost) * 100);
    lines.push(
      percent < 3
        ? t(lang, "statsTrendFlat")
        : t(lang, diff >= 0 ? "statsTrendMore" : "statsTrendLess", {
            percent: String(percent),
          })
    );
  } else if (previous && snapshot.cost <= 0) {
    // Both windows are free: there is a previous period, it just cost nothing.
    lines.push(t(lang, "statsTrendFlat"));
  } else if (previous) {
    lines.push(`<i>${t(lang, "statsNoPrev")}</i>`);
  }

  const budget = options.budget;
  if (budget && budget.limit > 0) {
    const spent = Math.max(0, budget.limit - Math.max(0, budget.left));
    const percent = Math.max(
      0,
      Math.min(100, Math.round((spent / budget.limit) * 100))
    );
    lines.push(
      t(lang, "statsBudgetLeft", {
        spent: formatCost(spent),
        limit: formatCost(budget.limit),
        percent: String(percent),
      }),
      `${bar(percent, 100)}`
    );
  }

  const forecast = options.forecast;
  if (forecast && forecast.projected > 0) {
    lines.push(
      forecast.percent === undefined
        ? t(lang, "statsForecast", { cost: formatCost(forecast.projected) })
        : t(lang, "statsForecastBudget", {
            cost: formatCost(forecast.projected),
            percent: String(forecast.percent),
          })
    );
  }

  const timeline = options.timeline;
  if (timeline && timeline.length > 1) {
    const peak = Math.max(...timeline.map((bucket) => bucket.cost), 0);
    // All-zero weeks would just be a flat line; skip it instead.
    if (peak > 0) {
      lines.push(
        t(lang, "statsSpark", {
          bars: `<code>${sparkline(timeline)}</code>`,
          peak: formatCost(peak),
        })
      );
    }
  }

  const hours = options.hours;
  if (hours && hours.length > 0) {
    const peak = hours.reduce(
      (best, bucket) => (bucket.cost > best.cost ? bucket : best),
      hours[0]!
    );
    if (peak.cost > 0) {
      lines.push(
        t(lang, "statsHeat", {
          bars: `<code>${sparkline(hours)}</code>`,
          hour: `${String(peak.label).padStart(2, "0")}:00`,
          cost: formatCost(peak.cost),
          sessions: String(peak.sessions),
        })
      );
    }
  }

  const lifetime = options.lifetime;
  if (lifetime && lifetime.cost > 0) {
    lines.push(
      t(lang, "statsLifetime", {
        cost: formatCost(lifetime.cost),
        sessions: String(lifetime.sessions),
      })
    );
  }

  const previousProjects = new Map(
    (options.previous?.projects ?? []).map((project) => [project.label, project.cost])
  );
  const trendOf = (project: StatsProject): string => {
    const before = previousProjects.get(project.label);
    if (!options.previous || before === undefined || before <= 0) return "";
    const percent = Math.round(((project.cost - before) / before) * 100);
    if (Math.abs(percent) < 10) return "";
    return ` · ${percent > 0 ? "▲" : "▼"}${Math.abs(percent)}%`;
  };

  const maxProject = Math.max(...snapshot.projects.map((p) => p.cost), 0);
  lines.push("", `<b>${t(lang, "statsProjectsHeader")}</b>`);
  const shown = snapshot.projects.slice(0, 6);
  for (const project of shown) {
    lines.push(
      t(lang, "statsProjectLine", {
        bar: bar(project.cost, maxProject),
        project: escapeHtml(project.label),
        cost: formatCost(project.cost),
        sessions: String(project.sessions),
        trend: trendOf(project),
      })
    );
  }
  if (snapshot.projects.length > shown.length) {
    lines.push(`<i>+${snapshot.projects.length - shown.length}</i>`);
  }

  if (snapshot.models.length > 1) {
    const maxModel = Math.max(...snapshot.models.map((m) => m.cost), 0);
    lines.push("", `<b>${t(lang, "statsModelsHeader")}</b>`);
    for (const model of snapshot.models) {
      lines.push(
        t(lang, "statsModelLine", {
          bar: bar(model.cost, maxModel, 6),
          model: `<code>${escapeHtml(truncate(model.label, 38))}</code>`,
          cost: formatCost(model.cost),
        })
      );
    }
  }

  if (snapshot.agents.length > 1) {
    const maxAgent = Math.max(...snapshot.agents.map((agent) => agent.cost), 0);
    lines.push("", `<b>${t(lang, "statsAgentsHeader")}</b>`);
    for (const agent of snapshot.agents) {
      lines.push(
        t(lang, "statsAgentLine", {
          bar: bar(agent.cost, maxAgent, 6),
          agent: `<code>${escapeHtml(truncate(agent.label, 24))}</code>`,
          cost: formatCost(agent.cost),
        })
      );
    }
  }

  if (snapshot.top.length > 0) {
    const medals = ["🥇", "🥈", "🥉"];
    lines.push("", `<b>${t(lang, "statsTopHeader")}</b>`);
    snapshot.top.forEach((item, index) => {
      lines.push(
        `${medals[index] ?? "•"} ${t(lang, "statsTopLine", {
          project: escapeHtml(item.project),
          title: escapeHtml(truncate(item.title, 60)),
          cost: formatCost(item.cost),
        })}`
      );
    });
  }
  return lines.join("\n");
}

/** Daily/weekly digest: the same body, with a trend against `previous`. */
export function formatDigest(
  snapshot: StatsSnapshot,
  previous: StatsSnapshot | undefined,
  lang: AppConfig["language"],
  header: string
): string {
  return formatStats(snapshot, lang, header, { previous });
}

/** Last `user` text in a session (used by the "retry" button). */
export async function lastUserText(
  ctx: AppContext,
  sessionID: string
): Promise<string | undefined> {
  const read = ctx.client.session?.context;
  if (!read) return undefined;
  try {
    const page = await read({ sessionID });
    const messages = unwrapArray<V2SessionMessage>(page);
    for (let i = messages.length - 1; i >= 0; i--) {
      const message = messages[i];
      const type = message.type ?? message.role;
      if (type !== "user") continue;
      const parts = message.content ?? message.parts ?? [];
      const text = parts
        .filter((part) => part?.type === "text" && typeof part.text === "string")
        .map((part) => part.text!.trim())
        .filter((part) => part !== "")
        .join("\n")
        .trim();
      if (text) return text;
    }
    return undefined;
  } catch (error) {
    ctx.logError(`session.context failed: ${String(error)}`);
    return undefined;
  }
}

/** Case-insensitive title search across every known project. */
export async function searchSessions(
  ctx: AppContext,
  query: string,
  limit = 8
): Promise<V2SessionInfo[]> {
  const needle = query.trim().toLowerCase();
  if (needle === "") return [];
  return (await listAllSessions(ctx))
    .filter((session) => typeof session.id === "string" && !session.parentID)
    .filter((session) => (session.title ?? "").toLowerCase().includes(needle))
    .sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))
    .slice(0, limit);
}

/** Changed files of the session's newest turn, or an empty list. */
export async function sessionDiff(
  ctx: AppContext,
  sessionID: string
): Promise<{ file: string; patch: string; additions: number; deletions: number; status: string }[]> {
  const diff = ctx.client.session?.diff;
  if (!diff) return [];
  try {
    const page = await diff({ sessionID });
    const files = Array.isArray(page) ? page : Array.isArray(page?.data) ? page.data : [];
    return files.filter((item) => typeof item?.file === "string");
  } catch (error) {
    ctx.logError(`session.diff failed: ${String(error)}`);
    return [];
  }
}

/** Local midnight of the given instant. */
export function localMidnight(now = Date.now()): number {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

export function truncateTitle(text: string): string {
  return truncate(text.replace(/\s+/g, " ").trim(), 60);
}

/** Full transcript of a session (empty when the host has no context API). */
export async function sessionMessages(
  ctx: AppContext,
  sessionID: string
): Promise<V2SessionMessage[]> {
  const read = ctx.client.session?.context;
  if (!read) return [];
  try {
    return unwrapArray<V2SessionMessage>(await read({ sessionID }));
  } catch (error) {
    ctx.logError(`session.context failed: ${String(error)}`);
    return [];
  }
}

/** Plain text of a transcript message (user text or assistant text parts). */
function messageText(message: V2SessionMessage): string {
  if (typeof message.text === "string" && message.text.trim() !== "") {
    return message.text.trim();
  }
  const parts = message.content ?? message.parts ?? [];
  return parts
    .filter((part) => part?.type === "text" && typeof part.text === "string")
    .map((part) => part.text!.trim())
    .filter((text) => text !== "")
    .join("\n");
}

/** Newest user message with text (used by "undo last turn"). */
export async function lastUserMessage(
  ctx: AppContext,
  sessionID: string
): Promise<{ id: string; text: string } | undefined> {
  const messages = await sessionMessages(ctx, sessionID);
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if ((message.type ?? message.role) !== "user") continue;
    const text = messageText(message);
    if (text !== "" && typeof message.id === "string") return { id: message.id, text };
  }
  return undefined;
}

export interface TranscriptMatch {
  session: V2SessionInfo;
  snippet: string;
}

/**
 * Search the newest `maxSessions` transcripts for a case-insensitive substring.
 * Fully client-side: the v2 list endpoint only searches titles.
 */
export async function searchTranscripts(
  ctx: AppContext,
  query: string,
  sessions: V2SessionInfo[],
  limit = 8,
  maxSessions = 12
): Promise<TranscriptMatch[]> {
  const needle = query.trim().toLowerCase();
  if (needle === "") return [];
  const recent = sessions
    .filter((session) => typeof session.id === "string" && !session.parentID)
    .sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))
    .slice(0, maxSessions);

  const matches = await Promise.allSettled(
    recent.map(async (session) => {
      const messages = await sessionMessages(ctx, session.id);
      for (let i = messages.length - 1; i >= 0; i--) {
        const text = messageText(messages[i]);
        const at = text.toLowerCase().indexOf(needle);
        if (at < 0) continue;
        const start = Math.max(0, at - 60);
        const end = Math.min(text.length, at + needle.length + 90);
        const snippet =
          `${start > 0 ? "…" : ""}${text.slice(start, end).replace(/\s+/g, " ").trim()}${
            end < text.length ? "…" : ""
          }`;
        return { session, snippet } satisfies TranscriptMatch;
      }
      return undefined;
    })
  );

  return matches
    .filter(
      (result): result is PromiseFulfilledResult<TranscriptMatch | undefined> =>
        result.status === "fulfilled" && result.value !== undefined
    )
    .map((result) => result.value!)
    .slice(0, limit);
}

/** Rename/archive through whichever update method the host exposes. */
export async function updateSession(
  ctx: AppContext,
  sessionID: string,
  patch: { title?: string; archived?: boolean }
): Promise<void> {
  const update = ctx.client.session?.update ?? ctx.client.session?.patch;
  if (!update) throw new Error("session.update is not available on this host");
  await update({ sessionID, ...patch });
}

export async function deleteSession(ctx: AppContext, sessionID: string): Promise<void> {
  const remove = ctx.client.session?.remove ?? ctx.client.session?.delete;
  if (!remove) throw new Error("session.delete is not available on this host");
  await remove({ sessionID });
}

export async function compactSession(ctx: AppContext, sessionID: string): Promise<void> {
  const compact = ctx.client.session?.compact;
  if (!compact) throw new Error("session.compact is not available on this host");
  await compact({ sessionID });
}

export async function forkSession(
  ctx: AppContext,
  sessionID: string
): Promise<V2SessionInfo | undefined> {
  const fork = ctx.client.session?.fork;
  if (!fork) throw new Error("session.fork is not available on this host");
  const result = await fork({ sessionID });
  return ((result as { data?: V2SessionInfo } | undefined)?.data ?? result) as
    | V2SessionInfo
    | undefined;
}

/** Remove the newest user turn (text only; files are kept). */
export async function undoLastTurn(ctx: AppContext, sessionID: string): Promise<string> {
  const revert = ctx.client.session?.revert;
  const stage = revert?.stage ?? ctx.client.session?.stageRevert;
  const commit = revert?.commit ?? ctx.client.session?.commitRevert;
  if (!stage || !commit) throw new Error("session revert is not available on this host");
  const last = await lastUserMessage(ctx, sessionID);
  if (!last) throw new Error("no user message to undo");
  await stage({ sessionID, messageID: last.id, files: false });
  await commit({ sessionID });
  return last.id;
}

