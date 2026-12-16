import type { Deployment } from "./types";

interface VProject {
  name: string;
  link?: { type?: string; repo?: string; org?: string };
  latestDeployments?: { readyState: string; url: string; createdAt: number; target?: string | null }[];
  targets?: { production?: { readyState: string; url: string; createdAt: number; alias?: string[] } };
}

/** Projets Vercel indexés par nom de dépôt GitHub (en minuscules) et par nom de projet. */
export async function getVercelDeployments(): Promise<Map<string, Deployment> | null> {
  const token = process.env.VERCEL_TOKEN;
  if (!token) return null;
  const team = process.env.VERCEL_TEAM_ID;
  const qs = new URLSearchParams({ limit: "100" });
  if (team) qs.set("teamId", team);
  const res = await fetch(`https://api.vercel.com/v10/projects?${qs}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Vercel ${res.status}`);
  const { projects } = (await res.json()) as { projects: VProject[] };
  const map = new Map<string, Deployment>();
  const teamSlug = process.env.VERCEL_TEAM_SLUG;
  for (const p of projects) {
    const prod = p.targets?.production;
    const last = prod ?? p.latestDeployments?.[0];
    if (!last) continue;
    const alias = prod?.alias?.[0];
    const dep: Deployment = {
      state: last.readyState,
      url: alias ? `https://${alias}` : last.url ? `https://${last.url}` : null,
      createdAt: new Date(last.createdAt).toISOString(),
      projectName: p.name,
      dashboardUrl: teamSlug ? `https://vercel.com/${teamSlug}/${p.name}` : `https://vercel.com/dashboard`,
    };
    map.set(p.name.toLowerCase(), dep);
    if (p.link?.repo) map.set(`repo:${p.link.repo.toLowerCase()}`, dep);
  }
  return map;
}
