/**
 * Read-only GitHub intake for the Telegram panel.
 *
 * The repository is discovered from the `origin` remote of the project (or an
 * explicit `github.repo` option). Issues and pull requests are fetched from the
 * public REST API; `github.token` / `GITHUB_TOKEN` unlocks private repositories
 * and the higher authenticated rate limit. Nothing is written back to GitHub:
 * "take into work" only forwards the issue text to a new or existing session.
 */

import { gitRemote } from "./git.ts";

const API = "https://api.github.com";
const USER_AGENT = "opencode-telegram-notify";
const TIMEOUT_MS = 12_000;
const MAX_ITEMS = 20;

export interface GithubRepoRef {
  owner: string;
  repo: string;
}

export interface GithubIssueInfo {
  number: number;
  title: string;
  url: string;
  author?: string;
  labels: string[];
  body: string;
  comments: number;
  /** True for an entry that is really a pull request. */
  pull: boolean;
  draft: boolean;
  updatedAt?: string;
}

export interface GithubRepoT {
  fullName: string;
  url: string;
  description?: string;
  stars: number;
  openIssues: number;
  private: boolean;
  branch?: string;
}

export interface GithubSnapshot {
  repo: GithubRepoT;
  issues: GithubIssueInfo[];
  pulls: GithubIssueInfo[];
}

export type GithubResult<T> =
  | { ok: true; data: T }
  | { ok: false; status?: number; error: string };

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

/** Parse every common GitHub clone URL (ssh, https, `owner/repo`). */
export function parseGithubRepo(value: string): GithubRepoRef | undefined {
  const cleaned = value.trim();
  if (cleaned === "") return undefined;
  const match =
    /^(?:git@|ssh:\/\/git@)github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i.exec(cleaned) ??
    /^https?:\/\/(?:[^@/\s]+@)?github\.com\/([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i.exec(cleaned) ??
    /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/.exec(cleaned);
  if (!match) return undefined;
  const owner = match[1] ?? "";
  const repo = (match[2] ?? "").replace(/\.git$/i, "");
  if (owner === "" || repo === "" || owner === "." || repo === ".") return undefined;
  return { owner, repo };
}

/** Repository of the project: config override first, then the origin remote. */
export async function githubRepoFor(
  directory: string,
  override?: string
): Promise<GithubRepoRef | undefined> {
  const configured = override ? parseGithubRepo(override) : undefined;
  if (configured) return configured;
  const remote = await gitRemote(directory);
  return remote ? parseGithubRepo(remote) : undefined;
}

async function api<T>(path: string, token?: string): Promise<GithubResult<T>> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": USER_AGENT,
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const response = await fetch(`${API}${path}`, {
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      let message = response.statusText;
      try {
        const body = (await response.json()) as { message?: unknown };
        if (typeof body.message === "string" && body.message.trim() !== "") message = body.message;
      } catch {
        // the body is not JSON (proxy error page, empty response, ...)
      }
      return { ok: false, status: response.status, error: `${response.status} ${message}`.trim() };
    }
    return { ok: true, data: (await response.json()) as T };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: message.slice(0, 300) };
  }
}

function issueInfo(raw: unknown): GithubIssueInfo | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const item = raw as {
    number?: unknown;
    title?: unknown;
    html_url?: unknown;
    body?: unknown;
    comments?: unknown;
    updated_at?: unknown;
    draft?: unknown;
    pull_request?: unknown;
    user?: { login?: unknown };
    labels?: Array<string | { name?: unknown }>;
  };
  if (typeof item.number !== "number" || !Number.isFinite(item.number)) return undefined;
  const title = text(item.title) ?? `#${item.number}`;
  return {
    number: item.number,
    title,
    url: text(item.html_url) ?? "",
    author: text(item.user?.login),
    labels: (item.labels ?? [])
      .map((label) => (typeof label === "string" ? label : text(label?.name)))
      .filter((label): label is string => label !== undefined),
    body: typeof item.body === "string" ? item.body : "",
    comments: typeof item.comments === "number" ? item.comments : 0,
    pull: item.pull_request !== undefined,
    draft: item.draft === true,
    updatedAt: text(item.updated_at),
  };
}

/** Fetch the repository, its open issues and its open pull requests. */
export async function fetchGithubSnapshot(
  ref: GithubRepoRef,
  token?: string
): Promise<GithubResult<GithubSnapshot>> {
  const base = `/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}`;
  const [summary, issues, pulls] = await Promise.all([
    api<{
      full_name?: unknown;
      html_url?: unknown;
      description?: unknown;
      stargazers_count?: unknown;
      open_issues_count?: unknown;
      private?: unknown;
      default_branch?: unknown;
    }>(base, token),
    api<unknown[]>(`${base}/issues?state=open&sort=updated&per_page=${MAX_ITEMS}`, token),
    api<unknown[]>(`${base}/pulls?state=open&sort=updated&per_page=${MAX_ITEMS}`, token),
  ]);
  if (!summary.ok) return summary;
  const body = summary.data;
  const repo: GithubRepoT = {
    fullName: text(body.full_name) ?? `${ref.owner}/${ref.repo}`,
    url: text(body.html_url) ?? `https://github.com/${ref.owner}/${ref.repo}`,
    description: text(body.description),
    stars: typeof body.stargazers_count === "number" ? body.stargazers_count : 0,
    openIssues: typeof body.open_issues_count === "number" ? body.open_issues_count : 0,
    private: body.private === true,
    branch: text(body.default_branch),
  };
  const parse = (list: GithubResult<unknown[]>): GithubIssueInfo[] =>
    list.ok
      ? list.data
          .map(issueInfo)
          .filter((item): item is GithubIssueInfo => item !== undefined)
          .slice(0, MAX_ITEMS)
      : [];
  return {
    ok: true,
    data: {
      repo,
      // The issues endpoint returns pull requests too; keep the lists disjoint.
      issues: parse(issues).filter((item) => !item.pull),
      pulls: parse(pulls),
    },
  };
}
