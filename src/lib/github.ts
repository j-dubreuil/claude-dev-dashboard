import type { CiState, CommitInfo, PullRequest } from "./types";

const API = "https://api.github.com";

export class RateLimitError extends Error {}

function headers(): HeadersInit {
  const h: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "claude-dev-dashboard",
  };
  const token = process.env.GITHUB_TOKEN;
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

export async function gh<T>(path: string, { allow404 = false } = {}): Promise<T | null> {
  const res = await fetch(`${API}${path}`, { headers: headers(), cache: "no-store" });
  if (res.status === 404 && allow404) return null;
  if (res.status === 409 && allow404) return null; // dépôt vide
  if ((res.status === 403 || res.status === 429) && res.headers.get("x-ratelimit-remaining") === "0") {
    throw new RateLimitError("Limite de l'API GitHub atteinte");
  }
  if (!res.ok) throw new Error(`GitHub ${res.status} sur ${path}`);
  return (await res.json()) as T;
}

const CLAUDE_RE = /co-authored-by:\s*claude|claude\.ai\/code|generated with \[claude code\]|🤖 generated with/i;

export function isClaudeText(...texts: (string | null | undefined)[]) {
  return texts.some((t) => !!t && CLAUDE_RE.test(t));
}

export interface GhRepo {
  name: string;
  full_name: string;
  description: string | null;
  html_url: string;
  homepage: string | null;
  language: string | null;
  private: boolean;
  archived: boolean;
  fork: boolean;
  stargazers_count: number;
  pushed_at: string;
  created_at: string;
  default_branch: string;
  open_issues_count: number;
}

export async function listRepos(owner: string): Promise<GhRepo[]> {
  // Avec un jeton, on récupère aussi les dépôts privés du propriétaire.
  const path = process.env.GITHUB_TOKEN
    ? `/user/repos?affiliation=owner&per_page=100&sort=pushed`
    : `/users/${owner}/repos?per_page=100&sort=pushed`;
  try {
    const repos = (await gh<GhRepo[]>(path)) ?? [];
    return repos.filter((r) => r.full_name.toLowerCase().startsWith(owner.toLowerCase() + "/"));
  } catch (e) {
    if (e instanceof RateLimitError || !process.env.GITHUB_TOKEN) throw e;
    // Jeton à portée limitée : repli sur la liste publique
    return (await gh<GhRepo[]>(`/users/${owner}/repos?per_page=100&sort=pushed`)) ?? [];
  }
}

export async function getLanguages(fullName: string) {
  return (await gh<Record<string, number>>(`/repos/${fullName}/languages`, { allow404: true })) ?? {};
}

interface GhPull {
  number: number;
  title: string;
  html_url: string;
  draft: boolean;
  created_at: string;
  body: string | null;
  user: { login: string } | null;
  head: { ref: string };
}

export async function getPulls(fullName: string): Promise<PullRequest[]> {
  const pulls = (await gh<GhPull[]>(`/repos/${fullName}/pulls?state=open&per_page=50`, { allow404: true })) ?? [];
  return pulls.map((p) => ({
    number: p.number,
    title: p.title,
    url: p.html_url,
    draft: p.draft,
    createdAt: p.created_at,
    author: p.user?.login ?? "?",
    byClaude: p.head.ref.startsWith("claude/") || isClaudeText(p.body),
  }));
}

interface GhRuns {
  workflow_runs: {
    name: string | null;
    html_url: string;
    status: string;
    conclusion: string | null;
    updated_at: string;
  }[];
}

export async function getCi(fullName: string, branch: string) {
  const runs = await gh<GhRuns>(
    `/repos/${fullName}/actions/runs?per_page=1&branch=${encodeURIComponent(branch)}`,
    { allow404: true },
  );
  const run = runs?.workflow_runs?.[0];
  if (!run) return { state: "none" as CiState, name: null, url: null, updatedAt: null };
  let state: CiState = "running";
  if (run.status === "completed") {
    state = run.conclusion === "success" || run.conclusion === "skipped" || run.conclusion === "neutral" ? "success" : "failure";
  }
  return { state, name: run.name, url: run.html_url, updatedAt: run.updated_at };
}

interface GhCommit {
  sha: string;
  html_url: string;
  commit: { message: string; author: { name: string; date: string } | null };
  author: { login: string } | null;
}

export async function getCommits(fullName: string, sinceIso: string): Promise<CommitInfo[]> {
  const out: CommitInfo[] = [];
  for (let page = 1; page <= 3; page++) {
    const list =
      (await gh<GhCommit[]>(`/repos/${fullName}/commits?since=${sinceIso}&per_page=100&page=${page}`, {
        allow404: true,
      })) ?? [];
    for (const c of list) {
      out.push({
        sha: c.sha,
        message: c.commit.message.split("\n")[0],
        date: c.commit.author?.date ?? "",
        url: c.html_url,
        author: c.author?.login ?? c.commit.author?.name ?? "?",
        byClaude: isClaudeText(c.commit.message) || /claude/i.test(c.commit.author?.name ?? ""),
      });
    }
    if (list.length < 100) break;
  }
  return out;
}

export async function getLatestCommit(fullName: string): Promise<CommitInfo | null> {
  const list = (await gh<GhCommit[]>(`/repos/${fullName}/commits?per_page=1`, { allow404: true })) ?? [];
  const c = list[0];
  if (!c) return null;
  return {
    sha: c.sha,
    message: c.commit.message.split("\n")[0],
    date: c.commit.author?.date ?? "",
    url: c.html_url,
    author: c.author?.login ?? c.commit.author?.name ?? "?",
    byClaude: isClaudeText(c.commit.message),
  };
}

export async function getLatestRelease(fullName: string) {
  const r = await gh<{ tag_name: string; html_url: string; published_at: string }>(
    `/repos/${fullName}/releases/latest`,
    { allow404: true },
  );
  return r ? { tag: r.tag_name, url: r.html_url, date: r.published_at } : null;
}
