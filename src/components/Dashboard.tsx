"use client";

import { createContext, useContext, useEffect, useMemo, useState, useTransition } from "react";
import type { Alert, DashboardData, Project } from "@/lib/types";
import { ActivityChart, Sparkline } from "./ActivityChart";
import { LANG_COLORS, OTHER_COLOR, SERIES, langColor, pct, relative } from "@/lib/format";
import { refreshAction } from "@/app/actions";

type Sort = "activity" | "commits" | "name" | "alerts";
type View = "cards" | "table";

/** Heure de référence : celle des données au rendu serveur, puis l'heure réelle côté navigateur. */
const NowContext = createContext(0);
const useNow = () => useContext(NowContext);

export function Dashboard({ data }: { data: DashboardData }) {
  const [now, setNow] = useState(() => Date.parse(data.generatedAt));
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, []);
  return (
    <NowContext.Provider value={now}>
      <DashboardInner data={data} />
    </NowContext.Provider>
  );
}

function DashboardInner({ data }: { data: DashboardData }) {
  const now = useNow();
  const [query, setQuery] = useState("");
  const [langs, setLangs] = useState<string[]>([]);
  const [status, setStatus] = useState<string>("tous");
  const [sort, setSort] = useState<Sort>("activity");
  const [view, setView] = useState<View>("cards");
  const [pending, startTransition] = useTransition();

  const allLangs = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of data.projects) if (p.language) m.set(p.language, (m.get(p.language) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [data.projects]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = data.projects.filter(
      (p) =>
        (!q || `${p.name} ${p.description ?? ""} ${p.platform}`.toLowerCase().includes(q)) &&
        (langs.length === 0 || (p.language && langs.includes(p.language))) &&
        (status === "tous" || p.status === status),
    );
    const by: Record<Sort, (a: Project, b: Project) => number> = {
      activity: (a, b) => +new Date(b.lastCommit?.date ?? b.pushedAt) - +new Date(a.lastCommit?.date ?? a.pushedAt),
      commits: (a, b) => b.commits30d - a.commits30d,
      name: (a, b) => a.name.localeCompare(b.name, "fr"),
      alerts: (a, b) => score(b.alerts) - score(a.alerts),
    };
    return [...list].sort(by[sort]);
  }, [data.projects, query, langs, status, sort]);

  const weekly = useMemo(
    () =>
      data.weekStarts.map((_, i) =>
        filtered.reduce(
          (acc, p) => ({ total: acc.total + (p.weekly[i]?.total ?? 0), claude: acc.claude + (p.weekly[i]?.claude ?? 0) }),
          { total: 0, claude: 0 },
        ),
      ),
    [filtered, data.weekStarts],
  );

  const kpi = useMemo(() => {
    const commits = filtered.reduce((s, p) => s + p.commits30d, 0);
    const claude = filtered.reduce((s, p) => s + p.claudeCommits30d, 0);
    const prs = filtered.flatMap((p) => p.pullRequests);
    return {
      active: filtered.filter((p) => p.status === "actif").length,
      total: filtered.length,
      commits,
      claudePct: pct(claude, commits),
      prs: prs.length,
      claudePrs: prs.filter((p) => p.byClaude).length,
      ciFail: filtered.filter((p) => p.ci.state === "failure").length,
      ciOk: filtered.filter((p) => p.ci.state === "success").length,
      deployed: filtered.filter((p) => p.deployment || p.homepage).length,
    };
  }, [filtered]);

  const alerts = useMemo(
    () => filtered.flatMap((p) => p.alerts).sort((a, b) => levelRank(a.level) - levelRank(b.level)),
    [filtered],
  );

  const langShare = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of filtered) for (const [l, b] of Object.entries(p.languages)) m.set(l, (m.get(l) ?? 0) + b);
    const total = [...m.values()].reduce((s, v) => s + v, 0);
    const sorted = [...m.entries()].sort((a, b) => b[1] - a[1]);
    const top = sorted.filter(([l]) => LANG_COLORS[l]).slice(0, 7);
    const rest = total - top.reduce((s, [, v]) => s + v, 0);
    const rows = top.map(([l, v]) => ({ lang: l, share: v / total }));
    if (rest > 0 && total) rows.push({ lang: "Autres", share: rest / total });
    return rows;
  }, [filtered]);

  const toggleLang = (l: string) => setLangs((s) => (s.includes(l) ? s.filter((x) => x !== l) : [...s, l]));

  return (
    <>
      {/* En-tête */}
      <header className="mb-6 border-b-[6px] border-[var(--jaune)] bg-[var(--bandeau)] text-white">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-end sm:justify-between sm:px-6 lg:px-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--jaune)]">Atelier Claude</p>
            <h1 className="mt-1 text-4xl font-semibold tracking-tight sm:text-5xl">
              Mes développements
            </h1>
            <p className="mt-2 text-sm text-[#dfe8ff]">
              {data.projects.length} dépôts de{" "}
              <a className="underline decoration-[#a9c4ff] underline-offset-4 hover:text-white" href={`https://github.com/${data.owner}`}>
                @{data.owner}
              </a>{" "}
              · mis à jour {relative(data.generatedAt, now)}
            </p>
          </div>
          <button
            onClick={() => startTransition(() => refreshAction())}
            disabled={pending}
            className="inline-flex items-center gap-2 self-start rounded-md bg-[var(--jaune)] px-4 py-2 text-sm font-semibold text-[#111c3d] transition hover:bg-[#ffe07a] focus-visible:outline-[var(--jaune)] disabled:opacity-60 sm:self-auto"
          >
            <span className={pending ? "animate-spin" : ""} aria-hidden>
              ↻
            </span>
            {pending ? "Actualisation…" : "Actualiser"}
          </button>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
        <Notices data={data} />

        {/* Indicateurs */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="Projets actifs" value={`${kpi.active}`} sub={`sur ${kpi.total} · commit < 30 j`} />
          <Kpi
            label="Commits (30 j)"
            value={`${kpi.commits}`}
            sub={
              <>
                <span style={{ color: SERIES.claude }}>■</span> {kpi.claudePct} % avec Claude
              </>
            }
          />
          <Kpi label="Pull requests ouvertes" value={`${kpi.prs}`} sub={`dont ${kpi.claudePrs} par Claude`} />
          <Kpi
            label="Intégration continue"
            value={kpi.ciFail ? `${kpi.ciFail} en échec` : `${kpi.ciOk} OK`}
            tone={kpi.ciFail ? "critical" : "good"}
            sub={`${kpi.deployed} ${kpi.deployed > 1 ? "projets" : "projet"} en ligne`}
          />
        </section>

        {/* Graphiques + alertes */}
        <section className="mt-6 grid gap-4 lg:grid-cols-3">
          <Panel className="lg:col-span-2" title="Activité sur 12 semaines" right={<Legend />}>
            <ActivityChart weekStarts={data.weekStarts} weekly={weekly} />
          </Panel>
          <Panel title="Langages (volume de code)">
            <ul className="space-y-2.5">
              {langShare.map((r) => (
                <li key={r.lang} className="text-sm">
                  <div className="flex justify-between text-[var(--text-2)]">
                    <span className="text-[var(--text-1)]">{r.lang}</span>
                    <span className="tabular-nums">{Math.round(r.share * 100)} %</span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-[var(--grid)]">
                    <div
                      className="h-1.5 rounded-full"
                      style={{ width: `${Math.max(2, r.share * 100)}%`, background: LANG_COLORS[r.lang] ?? OTHER_COLOR }}
                    />
                  </div>
                </li>
              ))}
              {langShare.length === 0 && <li className="text-sm text-[var(--text-3)]">Pas encore de données.</li>}
            </ul>
          </Panel>
        </section>

        <section className="mt-4">
          <Panel title={`À surveiller (${alerts.length})`}>
            {alerts.length === 0 ? (
              <p className="text-sm text-[var(--text-2)]">✓ Rien à signaler : CI au vert, pas de PR en attente.</p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {alerts.slice(0, 10).map((a, i) => (
                  <li key={i}>
                    <AlertRow alert={a} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </section>

        {/* Filtres */}
        <section className="z-20 -mx-4 sm:sticky sm:top-0 mt-8 border-b border-[var(--border)] bg-[var(--bg)]/85 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher un projet…"
              className="h-9 w-full rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 text-sm text-[var(--text-1)] placeholder:text-[var(--text-3)] focus:border-[var(--accent)] sm:w-60"
            />
            {allLangs.map(([l, n]) => {
              const on = langs.includes(l);
              return (
                <button
                  key={l}
                  onClick={() => toggleLang(l)}
                  aria-pressed={on}
                  className={`inline-flex h-9 items-center gap-2 rounded-full border px-3 text-sm transition ${
                    on
                      ? "border-[var(--text-2)] bg-[var(--surface-2)] text-[var(--text-1)]"
                      : "border-[var(--border)] text-[var(--text-2)] hover:text-[var(--text-1)]"
                  }`}
                >
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: langColor(l) }} />
                  {l}
                  <span className="text-[var(--text-3)]">{n}</span>
                </button>
              );
            })}
            <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
              <Select label="Filtrer par statut" value={status} onChange={setStatus} options={[["tous", "Tous statuts"], ["actif", "Actifs"], ["en pause", "En pause"], ["terminé", "Terminés"], ["archivé", "Archivés"]]} />
              <Select label="Trier les projets" value={sort} onChange={(v) => setSort(v as Sort)} options={[["activity", "Plus récents"], ["commits", "Plus de commits"], ["alerts", "Alertes d'abord"], ["name", "Nom A→Z"]]} />
              <div className="flex rounded-full border border-[var(--border)] p-0.5 text-sm">
                {(["cards", "table"] as View[]).map((v) => (
                  <button
                    key={v}
                    onClick={() => setView(v)}
                    className={`rounded-full px-3 py-1 ${view === v ? "bg-[var(--surface-2)] text-[var(--text-1)]" : "text-[var(--text-3)]"}`}
                  >
                    {v === "cards" ? "Cartes" : "Tableau"}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Projets */}
        <section className="mt-6">
          {filtered.length === 0 ? (
            <p className="py-16 text-center text-[var(--text-3)]">Aucun projet ne correspond aux filtres.</p>
          ) : view === "cards" ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {filtered.map((p) => (
                <ProjectCard key={p.fullName} p={p} />
              ))}
            </div>
          ) : (
            <ProjectTable projects={filtered} />
          )}
        </section>

        <footer className="mt-16 text-center text-xs text-[var(--text-3)]">
          Données GitHub{data.vercelConnected ? " et Vercel" : ""} · actualisées automatiquement toutes les heures.
          Commits et PR « Claude » détectés via la mention Co-Authored-By / Claude Code ou une branche <code>claude/</code>.
        </footer>
      </main>
    </>
  );
}

function score(a: Alert[]) {
  return a.reduce((s, x) => s + (x.level === "critical" ? 100 : x.level === "warning" ? 10 : 1), 0);
}
const levelRank = (l: Alert["level"]) => (l === "critical" ? 0 : l === "warning" ? 1 : 2);

function Notices({ data }: { data: DashboardData }) {
  const items: React.ReactNode[] = [];
  if (!data.authenticated)
    items.push(
      <>
        <b>Ajoutez un jeton GitHub</b> pour voir vos dépôts privés et éviter la limite de 60 requêtes/heure de l’API publique.{" "}
        <a
          className="underline"
          href="https://github.com/settings/personal-access-tokens/new?name=Dashboard%20Claude&description=Lecture%20seule%20pour%20le%20tableau%20de%20bord&expires_in=none&contents=read&metadata=read&pull_requests=read&actions=read"
          target="_blank"
        >
          Créer le jeton
        </a>{" "}
        puis ajoutez-le comme variable <code>GITHUB_TOKEN</code> {data.host === "vercel" ? "dans les réglages du projet Vercel" : "en secret du Worker Cloudflare (wrangler secret put GITHUB_TOKEN)"}.
      </>,
    );
  if (data.rateLimited)
    items.push(<>La limite de l’API GitHub a été atteinte : certaines données manquent. Nouvel essai dans quelques minutes.</>);
  if (!data.vercelConnected)
    items.push(
      <>
        Optionnel : ajoutez <code>VERCEL_TOKEN</code> (et <code>VERCEL_TEAM_ID</code>) pour afficher l’état des déploiements Vercel de
        chaque projet.
      </>,
    );
  if (!items.length && !data.errors.length) return null;
  return (
    <div className="mb-6 space-y-2">
      {items.map((n, i) => (
        <div key={i} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--text-2)]">
          <span className="mr-2 text-[var(--accent)]">ℹ︎</span>
          {n}
        </div>
      ))}
      {data.errors.length > 0 && (
        <details className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--text-2)]">
          <summary className="cursor-pointer">{data.errors.length} erreur(s) de collecte</summary>
          <ul className="mt-2 list-disc pl-5 text-xs">
            {data.errors.slice(0, 20).map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub: React.ReactNode; tone?: "good" | "critical" }) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
      <p className="text-xs text-[var(--text-2)]">{label}</p>
      <p className="mt-2 flex items-center gap-2 text-xl font-semibold tabular-nums text-[var(--text-1)] sm:text-3xl">
        {tone && <StatusDot state={tone === "good" ? "success" : "failure"} />}
        {value}
      </p>
      <p className="mt-1 text-xs text-[var(--text-3)]">{sub}</p>
    </div>
  );
}

function Panel({ title, right, children, className = "" }: { title: string; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 ${className}`}>
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-[var(--text-1)]">{title}</h2>
        {right}
      </div>
      {children}
    </div>
  );
}

function Legend() {
  return (
    <div className="flex gap-3 text-xs text-[var(--text-2)]">
      <span className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-sm" style={{ background: SERIES.claude }} /> Avec Claude
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-sm" style={{ background: SERIES.human }} /> Autres
      </span>
    </div>
  );
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-9 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--text-1)] focus:border-[var(--accent)]"
    >
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}

const STATUS_COLORS = { success: "var(--pastille-ok)", failure: "var(--pastille-ko)", running: "var(--pastille-warn)", none: "var(--pastille-none)" } as const;
const STATUS_ICON = { success: "✓", failure: "✕", running: "●", none: "–" } as const;

function StatusDot({ state }: { state: keyof typeof STATUS_COLORS }) {
  return (
    <span
      className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold text-black"
      style={{ background: STATUS_COLORS[state] }}
      aria-hidden
    >
      {STATUS_ICON[state]}
    </span>
  );
}

const CI_LABEL = { success: "CI OK", failure: "CI en échec", running: "CI en cours", none: "Pas de CI" };

function AlertRow({ alert }: { alert: Alert }) {
  const color = alert.level === "critical" ? "var(--pastille-ko)" : alert.level === "warning" ? "var(--pastille-warn)" : "var(--pastille-none)";
  const icon = alert.level === "critical" ? "✕" : alert.level === "warning" ? "!" : "i";
  const body = (
    <div className="flex items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm hover:border-[var(--text-3)]">
      <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-black" style={{ background: color }}>
        {icon}
      </span>
      <span>
        <span className="font-medium text-[var(--text-1)]">{alert.project}</span>
        <span className="text-[var(--text-2)]"> — {alert.message}</span>
      </span>
    </div>
  );
  return alert.url ? (
    <a href={alert.url} target="_blank" rel="noreferrer">
      {body}
    </a>
  ) : (
    body
  );
}

const STATUS_PILL: Record<Project["status"], string> = {
  actif: "text-[var(--ok)] border-[var(--ok)]/40",
  "en pause": "text-[var(--text-2)] border-[var(--border)]",
  terminé: "text-[var(--termine)] border-[var(--termine)]/40",
  archivé: "text-[var(--text-3)] border-[var(--border)]",
};

function ProjectCard({ p }: { p: Project }) {
  const now = useNow();
  const [open, setOpen] = useState(false);
  const color = langColor(p.language);
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 transition hover:border-[var(--text-3)]">
      <div className="absolute inset-x-0 top-0 h-0.5" style={{ background: color }} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <a href={p.url} target="_blank" rel="noreferrer" className="block truncate text-base font-semibold text-[var(--text-1)] hover:underline">
            {p.name}
          </a>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-2)]">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />
              {p.language ?? "—"}
            </span>
            <span>{p.platform}</span>
            {p.private && <span className="text-[var(--text-3)]">🔒 privé</span>}
          </div>
        </div>
        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs ${STATUS_PILL[p.status]}`}>{p.status}</span>
      </div>

      <p className="mt-3 line-clamp-2 min-h-[2.5rem] text-sm text-[var(--text-2)]">{p.description ?? <span className="text-[var(--text-3)]">Pas de description</span>}</p>
      {p.notes && <p className="mt-2 rounded-lg bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text-2)]">📝 {p.notes}</p>}

      <div className="mt-4 flex items-end justify-between">
        <div>
          <p className="text-2xl font-semibold tabular-nums text-[var(--text-1)]">{p.commits30d}</p>
          <p className="text-xs text-[var(--text-3)]">
            commits / 30 j{p.commits30d > 0 && <> · {pct(p.claudeCommits30d, p.commits30d)} % Claude</>}
          </p>
        </div>
        <Sparkline values={p.weekly.map((w) => w.total)} color={color} />
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
        <Chip>
          <StatusDot state={p.ci.state} />
          {p.ci.url ? (
            <a href={p.ci.url} target="_blank" rel="noreferrer" className="hover:underline">
              {CI_LABEL[p.ci.state]}
            </a>
          ) : (
            CI_LABEL[p.ci.state]
          )}
        </Chip>
        <Chip>
          <b className="tabular-nums text-[var(--text-1)]">{p.pullRequests.length}</b> PR
        </Chip>
        <Chip>
          <b className="tabular-nums text-[var(--text-1)]">{p.openIssues}</b> issues
        </Chip>
      </div>

      {p.lastCommit && (
        <a href={p.lastCommit.url} target="_blank" rel="noreferrer" className="mt-4 block rounded-lg bg-[var(--bg)] px-3 py-2 text-xs hover:bg-[var(--surface-2)]">
          <span className="text-[var(--text-3)]">Dernier commit {relative(p.lastCommit.date, now)}</span>
          {p.lastCommit.byClaude && <span className="ml-2" style={{ color: SERIES.claude }}>✻ Claude</span>}
          <span className="mt-0.5 block truncate text-[var(--text-1)]">{p.lastCommit.message}</span>
        </a>
      )}

      {p.alerts.length > 0 && (
        <ul className="mt-3 space-y-1">
          {p.alerts.slice(0, 2).map((a, i) => (
            <li key={i} className="flex items-center gap-2 text-xs text-[var(--text-2)]">
              <span style={{ color: a.level === "critical" ? "var(--ko)" : a.level === "warning" ? "var(--warn)" : "var(--info)" }}>
                {a.level === "critical" ? "✕" : a.level === "warning" ? "!" : "i"}
              </span>
              {a.message}
            </li>
          ))}
        </ul>
      )}

      {open && (
        <div className="mt-4 space-y-3 border-t border-[var(--border)] pt-4 text-xs">
          {p.pullRequests.length > 0 && (
            <div>
              <p className="mb-1 font-medium text-[var(--text-1)]">Pull requests ouvertes</p>
              <ul className="space-y-1">
                {p.pullRequests.slice(0, 5).map((pr) => (
                  <li key={pr.number} className="truncate">
                    <a href={pr.url} target="_blank" rel="noreferrer" className="text-[var(--text-2)] hover:text-[var(--text-1)]">
                      #{pr.number} {pr.title}
                    </a>
                    {pr.byClaude && <span style={{ color: SERIES.claude }}> ✻</span>}
                    {pr.draft && <span className="text-[var(--text-3)]"> (brouillon)</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {p.recentCommits.length > 0 && (
            <div>
              <p className="mb-1 font-medium text-[var(--text-1)]">Commits récents</p>
              <ul className="space-y-1">
                {p.recentCommits.slice(0, 5).map((c) => (
                  <li key={c.sha} className="flex gap-2">
                    <span className="w-16 shrink-0 text-[var(--text-3)]">{relative(c.date, now)}</span>
                    <a href={c.url} target="_blank" rel="noreferrer" className="truncate text-[var(--text-2)] hover:text-[var(--text-1)]">
                      {c.message}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-[var(--text-3)]">
            Créé {relative(p.createdAt, now)} · branche <code>{p.defaultBranch}</code>
            {p.release && (
              <>
                {" "}· version{" "}
                <a href={p.release.url} target="_blank" rel="noreferrer" className="underline">
                  {p.release.tag}
                </a>
              </>
            )}
          </p>
        </div>
      )}

      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4 text-xs">
        <LinkBtn href={p.url}>GitHub</LinkBtn>
        {p.homepage && <LinkBtn href={p.homepage}>Ouvrir l’app</LinkBtn>}
        {p.deployment && (
          <LinkBtn href={p.deployment.dashboardUrl}>
            ▲ Vercel · {p.deployment.state === "READY" ? "en ligne" : p.deployment.state.toLowerCase()}
          </LinkBtn>
        )}
        <button onClick={() => setOpen((o) => !o)} className="ml-auto text-[var(--text-3)] hover:text-[var(--text-1)]">
          {open ? "Moins ▲" : "Détails ▼"}
        </button>
      </div>
    </article>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return <div className="flex items-center gap-1.5 rounded-lg bg-[var(--bg)] px-2 py-1.5 text-[var(--text-2)]">{children}</div>;
}

function LinkBtn({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="rounded-full border border-[var(--border)] px-3 py-1 text-[var(--text-2)] hover:border-[var(--text-3)] hover:text-[var(--text-1)]">
      {children}
    </a>
  );
}

function ProjectTable({ projects }: { projects: Project[] }) {
  const now = useNow();
  return (
    <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className="text-xs text-[var(--text-3)]">
          <tr className="border-b border-[var(--border)]">
            <th className="px-4 py-3 font-medium">Projet</th>
            <th className="px-4 py-3 font-medium">Langage</th>
            <th className="px-4 py-3 font-medium">Statut</th>
            <th className="px-4 py-3 text-right font-medium">Commits 30 j</th>
            <th className="px-4 py-3 text-right font-medium">% Claude</th>
            <th className="px-4 py-3 text-right font-medium">PR</th>
            <th className="px-4 py-3 font-medium">CI</th>
            <th className="px-4 py-3 font-medium">Dernier commit</th>
          </tr>
        </thead>
        <tbody>
          {projects.map((p) => (
            <tr key={p.fullName} className="border-b border-[var(--border)] last:border-0 hover:bg-[var(--surface-2)]">
              <td className="px-4 py-3">
                <a href={p.url} target="_blank" rel="noreferrer" className="font-medium text-[var(--text-1)] hover:underline">
                  {p.name}
                </a>
                <div className="text-xs text-[var(--text-3)]">{p.platform}</div>
              </td>
              <td className="px-4 py-3 text-[var(--text-2)]">
                <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: langColor(p.language) }} />
                {p.language ?? "—"}
              </td>
              <td className="px-4 py-3 text-[var(--text-2)]">{p.status}</td>
              <td className="px-4 py-3 text-right tabular-nums text-[var(--text-1)]">{p.commits30d}</td>
              <td className="px-4 py-3 text-right tabular-nums text-[var(--text-2)]">{p.commits30d ? `${pct(p.claudeCommits30d, p.commits30d)} %` : "—"}</td>
              <td className="px-4 py-3 text-right tabular-nums text-[var(--text-2)]">{p.pullRequests.length}</td>
              <td className="px-4 py-3 text-[var(--text-2)]">
                <span className="inline-flex items-center gap-2">
                  <StatusDot state={p.ci.state} /> {CI_LABEL[p.ci.state]}
                </span>
              </td>
              <td className="px-4 py-3 text-[var(--text-2)]">{relative(p.lastCommit?.date ?? p.pushedAt, now)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
