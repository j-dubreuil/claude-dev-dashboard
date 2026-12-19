import type { DashboardData, Project } from "./types";

/** Données fictives pour le développement local (DASHBOARD_DEMO=1). Jamais utilisées en production. */
export function demoData(weekStarts: string[], now: number): DashboardData {
  const day = 86_400_000;
  const mk = (name: string, language: string, platform: string, seed: number, extra: Partial<Project> = {}): Project => {
    const weekly = weekStarts.map((_, i) => {
      const total = Math.max(0, Math.round(((Math.sin(i * 0.9 + seed) + 1) * 6 + seed) * (i / weekStarts.length + 0.3)));
      return { total, claude: Math.round(total * (0.4 + (seed % 3) * 0.15)) };
    });
    const c30 = weekly.slice(-4).reduce((s, w) => s + w.total, 0);
    const cl30 = weekly.slice(-4).reduce((s, w) => s + w.claude, 0);
    return {
      name, fullName: `demo/${name}`, description: `Projet de démonstration ${name}`, url: "https://github.com",
      homepage: null, language, languages: { [language]: 50000 * seed, CSS: 4000 }, platform, status: "actif",
      notes: null, private: false, stars: 0, pushedAt: new Date(now - seed * day).toISOString(),
      createdAt: new Date(now - 90 * day).toISOString(), defaultBranch: "main", openIssues: seed % 3,
      pullRequests: [], ci: { state: "success", name: "CI", url: null, updatedAt: null },
      lastCommit: { sha: "abc" + seed, message: "Ajoute l'écran de réglages", date: new Date(now - seed * day).toISOString(), url: "#", author: "claude", byClaude: true },
      recentCommits: [], weekly, commits30d: c30, claudeCommits30d: cl30, release: null, deployment: null, alerts: [], partial: false,
      ...extra,
    };
  };
  const projects = [
    mk("App-Web", "TypeScript", "Web", 1, { homepage: "https://example.com" }),
    mk("App-Android", "Kotlin", "Android", 2, {
      ci: { state: "failure", name: "Build", url: "#", updatedAt: null },
      alerts: [{ level: "critical", project: "App-Android", message: "CI en échec (Build)" }],
    }),
    mk("App-iOS", "Swift", "iOS", 3, {
      pullRequests: [{ number: 4, title: "Mode hors ligne", url: "#", draft: false, createdAt: new Date(now - 9 * day).toISOString(), author: "claude", byClaude: true }],
      alerts: [{ level: "warning", project: "App-iOS", message: "PR #4 ouverte depuis 9 jours" }],
    }),
    mk("Site-WP", "PHP", "WordPress", 5, { status: "en pause" }),
  ];
  return {
    owner: "demo", generatedAt: new Date(now).toISOString(), projects, weekStarts, errors: [],
    authenticated: true, vercelConnected: true, rateLimited: false, host: process.env.VERCEL ? "vercel" : "cloudflare",
  };
}
