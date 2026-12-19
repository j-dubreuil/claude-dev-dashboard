export type CiState = "success" | "failure" | "running" | "none";

export interface PullRequest {
  number: number;
  title: string;
  url: string;
  draft: boolean;
  createdAt: string;
  author: string;
  byClaude: boolean;
}

export interface CommitInfo {
  sha: string;
  message: string;
  date: string;
  url: string;
  author: string;
  byClaude: boolean;
}

export interface Deployment {
  state: string; // READY, ERROR, BUILDING...
  url: string | null;
  createdAt: string;
  projectName: string;
  dashboardUrl: string;
}

export interface Project {
  name: string;
  fullName: string;
  description: string | null;
  url: string;
  homepage: string | null;
  language: string | null;
  languages: Record<string, number>;
  platform: string;
  status: ProjectStatus;
  notes: string | null;
  private: boolean;
  stars: number;
  pushedAt: string;
  createdAt: string;
  defaultBranch: string;
  openIssues: number;
  pullRequests: PullRequest[];
  ci: { state: CiState; name: string | null; url: string | null; updatedAt: string | null };
  lastCommit: CommitInfo | null;
  recentCommits: CommitInfo[];
  /** commits per week, oldest first (WEEKS entries) */
  weekly: { total: number; claude: number }[];
  commits30d: number;
  claudeCommits30d: number;
  release: { tag: string; url: string; date: string } | null;
  deployment: Deployment | null;
  alerts: Alert[];
  partial: boolean;
}

export type ProjectStatus = "actif" | "en pause" | "terminé" | "archivé";

export interface Alert {
  level: "critical" | "warning" | "info";
  project: string;
  message: string;
  url?: string;
}

export interface DashboardData {
  owner: string;
  generatedAt: string;
  projects: Project[];
  weekStarts: string[];
  errors: string[];
  authenticated: boolean;
  vercelConnected: boolean;
  rateLimited: boolean;
  /** Hébergeur du tableau de bord, pour les messages de configuration. */
  host: "vercel" | "cloudflare";
}
