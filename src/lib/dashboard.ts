import { unstable_cache } from "next/cache";
import { OWNER, PROJECTS, platformFor } from "@/config/projects";
import {
  RateLimitError,
  getCi,
  getCommits,
  getLanguages,
  getLatestCommit,
  getLatestRelease,
  getPulls,
  listRepos,
  type GhRepo,
} from "./github";
import { getVercelDeployments } from "./vercel";
import { demoData } from "./demo";
import type { Alert, DashboardData, Deployment, Project, ProjectStatus } from "./types";

export const WEEKS = 12;
const DAY = 86_400_000;

async function pool<T, R>(items: T[], size: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await fn(items[idx]);
      }
    }),
  );
  return out;
}

function startOfWeek(d: Date) {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = (x.getUTCDay() + 6) % 7; // lundi = 0
  return new Date(x.getTime() - day * DAY);
}

async function settle<T>(p: Promise<T>, fallback: T, errs: string[], label: string): Promise<T> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof RateLimitError) throw e;
    errs.push(`${label} : ${(e as Error).message}`);
    return fallback;
  }
}

export async function buildProject(
  repo: GhRepo,
  now: number,
  weekStarts: Date[],
  deployments: Map<string, Deployment> | null,
  errors: string[],
): Promise<Project> {
  const o = PROJECTS[repo.name] ?? {};
  const since = weekStarts[0].toISOString();
  const errs: string[] = [];
  let partial = false;

  let languages: Record<string, number> = {};
  let pullRequests: Project["pullRequests"] = [];
  let ci: Project["ci"] = { state: "none", name: null, url: null, updatedAt: null };
  let commits: Project["recentCommits"] = [];
  let release: Project["release"] = null;
  let lastCommit: Project["lastCommit"] = null;
  try {
    [languages, pullRequests, ci, commits, release] = await Promise.all([
      settle(getLanguages(repo.full_name), {}, errs, "langages"),
      settle(getPulls(repo.full_name), [], errs, "PR"),
      settle(getCi(repo.full_name, repo.default_branch), ci, errs, "CI"),
      settle(getCommits(repo.full_name, since), [], errs, "commits"),
      settle(getLatestRelease(repo.full_name), null, errs, "release"),
    ]);
    lastCommit = commits[0] ?? (await settle(getLatestCommit(repo.full_name), null, errs, "dernier commit"));
  } catch (e) {
    if (!(e instanceof RateLimitError)) throw e;
    partial = true;
  }
  if (errs.length) {
    partial = true;
    errors.push(...errs.map((m) => `${repo.name} — ${m}`));
  }

  const weekly = weekStarts.map(() => ({ total: 0, claude: 0 }));
  for (const c of commits) {
    const t = new Date(c.date).getTime();
    let idx = weekStarts.length - 1;
    while (idx > 0 && t < weekStarts[idx].getTime()) idx--;
    if (t >= weekStarts[0].getTime()) {
      weekly[idx].total++;
      if (c.byClaude) weekly[idx].claude++;
    }
  }
  const last30 = commits.filter((c) => now - new Date(c.date).getTime() < 30 * DAY);

  const activityDate = lastCommit?.date ?? repo.pushed_at;
  const idleDays = Math.floor((now - new Date(activityDate).getTime()) / DAY);
  let status: ProjectStatus = o.status ?? (idleDays <= 30 ? "actif" : "en pause");
  if (repo.archived) status = "archivé";

  const deployment =
    deployments?.get(`repo:${repo.name.toLowerCase()}`) ??
    deployments?.get((o.vercelProject ?? repo.name).toLowerCase()) ??
    null;

  const alerts: Alert[] = [];
  const name = o.title ?? repo.name;
  if (ci.state === "failure")
    alerts.push({ level: "critical", project: name, message: `CI en échec (${ci.name ?? "workflow"})`, url: ci.url ?? undefined });
  if (deployment?.state === "ERROR")
    alerts.push({ level: "critical", project: name, message: "Dernier déploiement Vercel en erreur", url: deployment.dashboardUrl });
  for (const pr of pullRequests) {
    const age = Math.floor((now - new Date(pr.createdAt).getTime()) / DAY);
    if (age >= 7 && !pr.draft)
      alerts.push({ level: "warning", project: name, message: `PR #${pr.number} ouverte depuis ${age} jours`, url: pr.url });
  }
  if (status === "actif" && idleDays >= 14)
    alerts.push({ level: "info", project: name, message: `Aucun commit depuis ${idleDays} jours` });

  return {
    name,
    fullName: repo.full_name,
    description: repo.description,
    url: repo.html_url,
    homepage: repo.homepage || deployment?.url || null,
    language: repo.language,
    languages,
    platform: o.platform ?? platformFor(repo.language),
    status,
    notes: o.notes ?? null,
    private: repo.private,
    stars: repo.stargazers_count,
    pushedAt: repo.pushed_at,
    createdAt: repo.created_at,
    defaultBranch: repo.default_branch,
    openIssues: Math.max(0, repo.open_issues_count - pullRequests.length),
    pullRequests,
    ci,
    lastCommit,
    recentCommits: commits.slice(0, 8),
    weekly,
    commits30d: last30.length,
    claudeCommits30d: last30.filter((c) => c.byClaude).length,
    release,
    deployment,
    alerts,
    partial,
  };
}

type Fetcher = { fetch: typeof fetch };

/**
 * Sur Cloudflare Workers : auto-référence du Worker (binding WORKER_SELF_REFERENCE).
 * Une invocation de Worker est limitée à 50 sous-requêtes sur l'offre gratuite ; chaque dépôt
 * est donc collecté dans sa propre invocation (/api/project). Ailleurs (Vercel, next dev) : null.
 */
async function selfWorker(): Promise<Fetcher | null> {
  if (process.env.VERCEL || !process.env.CRON_SECRET) return null;
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const env = getCloudflareContext().env as unknown as Record<string, unknown>;
    return (env.WORKER_SELF_REFERENCE as Fetcher | undefined) ?? null;
  } catch {
    return null;
  }
}

async function buildProjectRemote(
  self: Fetcher,
  repo: GhRepo,
  now: number,
  weekStarts: Date[],
  deployments: Map<string, Deployment> | null,
  errors: string[],
): Promise<Project> {
  const res = await self.fetch("https://self.internal/api/project", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.CRON_SECRET}` },
    body: JSON.stringify({
      repo,
      now,
      weekStarts: weekStarts.map((d) => d.toISOString()),
      deployments: deployments ? [...deployments] : null,
    }),
  });
  if (!res.ok) throw new Error(`Collecte de ${repo.name} : HTTP ${res.status}`);
  const out = (await res.json()) as { project: Project; errors: string[] };
  errors.push(...out.errors);
  return out.project;
}

async function computeDashboard(): Promise<DashboardData> {
  const now = Date.now();
  const thisWeek = startOfWeek(new Date(now));
  const weekStarts = Array.from({ length: WEEKS }, (_, i) => new Date(thisWeek.getTime() - (WEEKS - 1 - i) * 7 * DAY));
  const errors: string[] = [];
  let rateLimited = false;

  if (process.env.DASHBOARD_DEMO === "1") {
    return demoData(weekStarts.map((d) => d.toISOString()), now);
  }

  let deployments: Map<string, Deployment> | null = null;
  try {
    deployments = await getVercelDeployments();
  } catch (e) {
    errors.push(`Vercel : ${(e as Error).message}`);
  }

  let projects: Project[] = [];
  try {
    const repos = (await listRepos(OWNER)).filter((r) => !r.fork && !PROJECTS[r.name]?.hidden);
    const self = await selfWorker();
    projects = await pool(repos, 4, (r) =>
      self
        ? buildProjectRemote(self, r, now, weekStarts, deployments, errors)
        : buildProject(r, now, weekStarts, deployments, errors),
    );
    rateLimited = projects.some((p) => p.partial) && errors.length === 0;
  } catch (e) {
    if (e instanceof RateLimitError) rateLimited = true;
    else errors.push((e as Error).message);
  }

  projects.sort((a, b) => +new Date(b.lastCommit?.date ?? b.pushedAt) - +new Date(a.lastCommit?.date ?? a.pushedAt));

  return {
    owner: OWNER,
    generatedAt: new Date(now).toISOString(),
    projects,
    weekStarts: weekStarts.map((d) => d.toISOString()),
    errors,
    authenticated: !!process.env.GITHUB_TOKEN,
    vercelConnected: deployments !== null,
    rateLimited,
    host: process.env.VERCEL ? "vercel" : "cloudflare",
  };
}

class IncompleteData extends Error {}
let lastPartial: DashboardData | null = null;

const isIncomplete = (d: DashboardData) => d.rateLimited || d.errors.length > 0 || d.projects.length === 0;

/** Données complètes : gardées une heure. Les données incomplètes ne sont jamais stockées ici. */
const fullCache = unstable_cache(
  async () => {
    const data = await computeDashboard();
    if (isIncomplete(data)) {
      lastPartial = data;
      throw new IncompleteData();
    }
    return data;
  },
  ["dashboard"],
  { tags: ["github"], revalidate: 3600 },
);

/** Données incomplètes (limite d'API, erreurs) : gardées seulement 5 minutes. */
const partialCache = unstable_cache(
  async () => {
    const data = lastPartial ?? (await computeDashboard());
    lastPartial = null;
    return data;
  },
  ["dashboard-partial"],
  { tags: ["github"], revalidate: 300 },
);

/**
 * Données du tableau de bord (tag « github »), avec le cache « classique » (unstable_cache),
 * compatible Vercel et Cloudflare Workers (OpenNext).
 * Actualisation : tâche planifiée horaire (/api/refresh) ou bouton « Actualiser ».
 */
export async function getDashboard(): Promise<DashboardData> {
  try {
    return await fullCache();
  } catch (e) {
    if (e instanceof IncompleteData || lastPartial) return partialCache();
    throw e;
  }
}
