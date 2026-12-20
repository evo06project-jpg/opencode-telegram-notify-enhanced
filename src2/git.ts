/**
 * Minimal read/commit/push surface for the Telegram git panel.
 *
 * The plugin never shells out through `cmd.exe`: arguments are passed directly
 * to git, the working directory is the session's project, and every call has a
 * hard timeout. Push is only offered after an explicit confirmation tap.
 */

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

export interface GitFile {
  code: string;
  path: string;
}

export interface GitStatus {
  branch: string;
  ahead: number;
  behind: number;
  files: GitFile[];
  lastCommit?: string;
  diffStat: string;
}

export interface GitResult {
  ok: boolean;
  output: string;
}

const TIMEOUT_MS = 20_000;
const MAX_BUFFER = 2 * 1024 * 1024;

async function git(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await run("git", ["-c", "core.quotepath=false", ...args], {
    cwd,
    timeout: TIMEOUT_MS,
    maxBuffer: MAX_BUFFER,
    windowsHide: true,
    encoding: "utf8",
  });
  return String(stdout ?? "");
}

function clean(error: unknown): string {
  const item = error as { stderr?: unknown; stdout?: unknown; message?: unknown } | undefined;
  const text =
    (typeof item?.stderr === "string" && item.stderr.trim() !== "" && item.stderr) ||
    (typeof item?.stdout === "string" && item.stdout.trim() !== "" && item.stdout) ||
    String(item?.message ?? error);
  return text.trim().slice(0, 1_500);
}

/** Decode one C-quoted path from `git status --porcelain`. */
function unquoteGitPath(value: string): string {
  if (!(value.startsWith('"') && value.endsWith('"'))) return value;
  const body = value.slice(1, -1);
  const parts: Buffer[] = [];
  let literal = "";
  const flushLiteral = (): void => {
    if (literal === "") return;
    // Encode whole runs so surrogate pairs (emoji and other non-BMP chars)
    // stay intact instead of turning into U+FFFD.
    parts.push(Buffer.from(literal, "utf8"));
    literal = "";
  };
  const escapes: Record<string, string> = {
    n: "\n",
    r: "\r",
    t: "\t",
    a: "\x07",
    b: "\b",
    f: "\f",
    v: "\v",
    "\\": "\\",
    '"': '"',
  };
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i]!;
    if (ch !== "\\") {
      literal += ch;
      continue;
    }
    flushLiteral();
    const next = body[i + 1];
    if (next === undefined) break;
    if (/[0-7]/.test(next)) {
      let oct = next;
      i += 1;
      for (let k = 0; k < 2 && i + 1 < body.length && /[0-7]/.test(body[i + 1]!); k += 1) {
        oct += body[i + 1];
        i += 1;
      }
      parts.push(Buffer.from([Number.parseInt(oct, 8) & 0xff]));
      continue;
    }
    const mapped = escapes[next];
    if (mapped !== undefined) {
      parts.push(Buffer.from(mapped, "utf8"));
      i += 1;
      continue;
    }
    parts.push(Buffer.from(next, "utf8"));
    i += 1;
  }
  flushLiteral();
  return Buffer.concat(parts).toString("utf8");
}

export async function gitStatus(cwd: string): Promise<GitStatus> {
  const porcelain = await git(cwd, [
    "status",
    "--porcelain=v1",
    "--branch",
    "--untracked-files=normal",
  ]);
  const lines = porcelain.split(/\r?\n/).filter((line) => line !== "");
  const header = lines[0]?.startsWith("## ") ? lines.shift()!.slice(3) : "";
  let branch = header;
  let ahead = 0;
  let behind = 0;
  const tracking = /^(.*?)(?:\.\.\.[^\s[]+)?(?:\s+\[(.*?)\])?$/.exec(header);
  if (tracking) {
    branch = tracking[1] ?? header;
    const flags = tracking[2] ?? "";
    ahead = Number(/ahead (\d+)/.exec(flags)?.[1] ?? 0);
    behind = Number(/behind (\d+)/.exec(flags)?.[1] ?? 0);
  }
  const files = lines.map((line) => ({
    code: line.slice(0, 2).trim() || "?",
    path: line
      .slice(3)
      .split(" -> ")
      .map((part) => unquoteGitPath(part))
      .join(" -> "),
  }));
  let lastCommit: string | undefined;
  try {
    lastCommit = (await git(cwd, ["log", "-1", "--format=%h %s"])).trim() || undefined;
  } catch {
    // an empty repository has no HEAD yet
  }
  let diffStat = "";
  try {
    diffStat = (await git(cwd, ["diff", "--stat"])).trim();
  } catch {
    // best effort
  }
  return {
    branch: branch || "(detached)",
    ahead,
    behind,
    files,
    lastCommit,
    diffStat,
  };
}

async function gitResult(cwd: string, args: string[]): Promise<GitResult> {
  try {
    const output = await git(cwd, args);
    return { ok: true, output: output.trim() };
  } catch (error) {
    return { ok: false, output: clean(error) };
  }
}

export function gitCommit(cwd: string, message: string): Promise<GitResult> {
  return (async () => {
    const added = await gitResult(cwd, ["add", "-A"]);
    if (!added.ok) return added;
    return gitResult(cwd, ["commit", "-m", message]);
  })();
}

export function gitPush(cwd: string): Promise<GitResult> {
  return gitResult(cwd, ["push"]);
}

/** URL of one remote (`origin` by default), or undefined when it is missing. */
export async function gitRemote(cwd: string, name = "origin"): Promise<string | undefined> {
  try {
    const url = (await git(cwd, ["remote", "get-url", name])).trim();
    return url === "" ? undefined : url;
  } catch {
    return undefined;
  }
}

export interface GitWorktree {
  path: string;
  head?: string;
  /** Short branch name (`refs/heads/` stripped). */
  branch?: string;
  detached: boolean;
  bare: boolean;
  locked?: string;
  prunable?: string;
  main: boolean;
  current: boolean;
  /** Number of changed files, when the folder could be inspected. */
  dirty?: number;
}

/** Error codes returned by gitWorktreeAdd for localized messages. */
export const WORKTREE_BAD_BRANCH = "__bad_branch__";
export const WORKTREE_PATH_EXISTS = "__path_exists__";

function samePath(a: string, b: string): boolean {
  const norm = (value: string): string =>
    path.resolve(value).replace(/\\/g, "/").replace(/\/+$/, "");
  const left = norm(a);
  const right = norm(b);
  return process.platform === "win32"
    ? left.toLowerCase() === right.toLowerCase()
    : left === right;
}

function parseWorktrees(text: string, cwd: string): GitWorktree[] {
  const out: GitWorktree[] = [];
  let cur: Partial<GitWorktree> = {};
  const flush = (): void => {
    const current = cur;
    cur = {};
    if (!current.path) return;
    out.push({
      path: current.path,
      ...(current.head ? { head: current.head } : {}),
      ...(current.branch ? { branch: current.branch } : {}),
      detached: current.detached === true,
      bare: current.bare === true,
      ...(current.locked !== undefined ? { locked: current.locked } : {}),
      ...(current.prunable !== undefined ? { prunable: current.prunable } : {}),
      main: out.length === 0,
      current: samePath(current.path, cwd),
    });
  };
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === "") {
      flush();
      continue;
    }
    const space = line.indexOf(" ");
    const key = space === -1 ? line : line.slice(0, space);
    const value = space === -1 ? "" : line.slice(space + 1).trim();
    if (key === "worktree") {
      if (cur.path) flush();
      cur.path = value;
    } else if (key === "HEAD") cur.head = value;
    else if (key === "branch") cur.branch = value.replace(/^refs\/heads\//, "");
    else if (key === "detached") cur.detached = true;
    else if (key === "bare") cur.bare = true;
    else if (key === "locked") cur.locked = value;
    else if (key === "prunable") cur.prunable = value;
  }
  flush();
  return out;
}

/** All worktrees of the repository, with a best-effort dirty-file count. */
export async function gitWorktrees(cwd: string): Promise<GitWorktree[]> {
  const list = parseWorktrees(await git(cwd, ["worktree", "list", "--porcelain"]), cwd);
  const targets = list.filter((wt) => !wt.bare && wt.prunable === undefined);
  // The screen shows at most 12 entries; a dozen `git status` processes at once
  // would storm a repo with many worktrees, so inspect them three at a time.
  let cursor = 0;
  const worker = async (): Promise<void> => {
    while (cursor < targets.length) {
      const wt = targets[cursor];
      cursor += 1;
      if (!wt) return;
      try {
        const changes = await git(wt.path, ["status", "--porcelain", "--untracked-files=normal"]);
        wt.dirty = changes.split(/\r?\n/).filter((line) => line !== "").length;
      } catch {
        // A worktree on a disconnected drive must not hide the rest.
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(3, targets.length) }, () => worker())
  );
  return list;
}

/** Deterministic sibling folder for a new worktree: `<repo>-wt-<slug>`. */
export function worktreeTargetPath(cwd: string, branch: string): string {
  const repo = path.resolve(cwd);
  const base = path.basename(repo) || "repo";
  const slug =
    branch
      .replace(/[^A-Za-z0-9._-]+/g, "-")
      .replace(/^[-.]+|[-.]+$/g, "")
      .slice(0, 40) || "worktree";
  // Any transformation (slashes, non-Latin names, trimming or 40-char cut)
  // can make different branches collide, so hash the original branch name.
  const suffix =
    slug === branch ? "" : `-${createHash("sha1").update(branch).digest("hex").slice(0, 6)}`;
  return path.join(path.dirname(repo), `${base}-wt-${slug}${suffix}`);
}

/**
 * Create a worktree next to the repository. A new branch is started from
 * HEAD; an existing local branch is checked out instead.
 */
export async function gitWorktreeAdd(
  cwd: string,
  rawBranch: string
): Promise<GitResult & { path?: string }> {
  const branch = rawBranch.trim();
  if (
    branch === "" ||
    branch.startsWith("-") ||
    /[\s~^:?*[\]\\]/.test(branch) ||
    branch === "@"
  ) {
    return { ok: false, output: WORKTREE_BAD_BRANCH };
  }
  const check = await gitResult(cwd, ["check-ref-format", "--branch", branch]);
  if (!check.ok || check.output === "") return { ok: false, output: WORKTREE_BAD_BRANCH };
  const target = worktreeTargetPath(cwd, branch);
  if (fs.existsSync(target)) return { ok: false, output: WORKTREE_PATH_EXISTS, path: target };
  const listed = await gitResult(cwd, ["branch", "--list", branch]);
  const exists = listed.ok && listed.output.trim() !== "";
  const args = exists
    ? ["worktree", "add", target, branch]
    : ["worktree", "add", "-b", branch, target, "HEAD"];
  try {
    const output = await git(cwd, args);
    return { ok: true, output: output.trim(), path: target };
  } catch (error) {
    return { ok: false, output: clean(error), path: target };
  }
}

/** Remove one linked worktree; refuses the main one and refuses dirty trees. */
export async function gitWorktreeRemove(cwd: string, target: string): Promise<GitResult> {
  let list: GitWorktree[];
  try {
    list = parseWorktrees(await git(cwd, ["worktree", "list", "--porcelain"]), cwd);
  } catch (error) {
    return { ok: false, output: clean(error) };
  }
  const found = list.find((wt) => samePath(wt.path, target));
  if (!found) return { ok: false, output: "worktree not found" };
  if (found.main) return { ok: false, output: "cannot remove the main worktree" };
  return gitResult(cwd, ["worktree", "remove", found.path]);
}

/** Drop records for worktrees whose folders are gone. */
export function gitWorktreePrune(cwd: string): Promise<GitResult> {
  return gitResult(cwd, ["worktree", "prune"]);
}
