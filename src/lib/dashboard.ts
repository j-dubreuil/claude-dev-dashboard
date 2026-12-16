import { cacheLife, cacheTag } from "next/cache";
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

async function buildProject(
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

/** Données du tableau de bord, mises en cache une heure (tag « github »). */
export async function getDashboard(): Promise<DashboardData> {
  "use cache";
  cacheTag("github");

  const now = Date.now();
  const thisWeek = startOfWeek(new Date(now));
  const weekStarts = Array.from({ length: WEEKS }, (_, i) => new Date(thisWeek.getTime() - (WEEKS - 1 - i) * 7 * DAY));
  const errors: string[] = [];
  let rateLimited = false;

  if (process.env.DASHBOARD_DEMO === "1") {
    cacheLife("minutes");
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
    projects = await pool(repos, 4, (r) => buildProject(r, now, weekStarts, deployments, errors));
    rateLimited = projects.some((p) => p.partial) && errors.length === 0;
  } catch (e) {
    if (e instanceof RateLimitError) rateLimited = true;
    else errors.push((e as Error).message);
  }

  // Données incomplètes : on ne les garde que 5 minutes.
  if (rateLimited || errors.length || projects.length === 0) cacheLife("minutes");
  else cacheLife("hours");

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
  };
}
