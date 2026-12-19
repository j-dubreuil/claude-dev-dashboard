# Mes développements · Atelier Claude

Tableau de bord Next.js (hébergé sur Vercel et sur Cloudflare Workers) qui centralise l'état des projets développés avec Claude :
activité sur 12 semaines (commits co-écrits par Claude vs autres), langages, CI GitHub Actions,
pull requests, issues, dernières versions, déploiements Vercel et alertes.

## Variables d'environnement

| Variable | Rôle |
|---|---|
| `GITHUB_OWNER` | Compte GitHub à suivre (défaut : `j-dubreuil`) |
| `GITHUB_TOKEN` | Recommandé. Jeton « fine-grained » en lecture seule (Contents, Metadata, Pull requests, Actions). Donne accès aux dépôts privés et lève la limite de 60 requêtes/heure. |
| `VERCEL_TOKEN`, `VERCEL_TEAM_ID`, `VERCEL_TEAM_SLUG` | Optionnel : état des déploiements Vercel de chaque projet. |
| `CRON_SECRET` | Protège `/api/refresh`, appelée toutes les heures par Vercel Schedules et par la tâche planifiée du Worker Cloudflare. |

## Personnaliser

`src/config/projects.ts` : plateforme, statut, notes, masquer un dépôt.

## Développement

```bash
npm install
DASHBOARD_DEMO=1 npm run dev   # données fictives, sans appel à GitHub
npm run dev                    # vraies données (GITHUB_TOKEN conseillé)
npm run preview                # build OpenNext + runtime Workers local (variables dans .dev.vars)
```

## Déploiement

Projet Vercel `claude-dev-dashboard` (équipe j-dubreuil's projects), relié à ce dépôt :
chaque push sur `main` déploie en production. L'actualisation horaire est déclarée dans `vercel.json` (`schedules`).

### Cloudflare Workers

Worker `claude-dev-dashboard` : <https://claude-dev-dashboard.jeremydubreuil.workers.dev>,
construit avec [OpenNext](https://opennext.js.org/cloudflare) (`open-next.config.ts`, `wrangler.jsonc`, `worker.ts`).

- Cache des données et des étiquettes dans Workers KV (`NEXT_INC_CACHE_KV`, `NEXT_TAG_CACHE_KV`).
- Actualisation horaire : `triggers.crons` dans `wrangler.jsonc`, traitée par `worker.ts` (appel interne de `/api/refresh`).
- Secrets : `npx wrangler secret put GITHUB_TOKEN` (indispensable : les IP de Cloudflare sont partagées et
  la limite publique de l’API GitHub y est vite atteinte), `CRON_SECRET` (déjà défini), optionnellement `VERCEL_TOKEN`…
- Déploiement manuel : `npm run deploy`. Automatique à chaque push sur `main` via
  `.github/workflows/deploy-cloudflare.yml`, dès que le secret `CLOUDFLARE_API_TOKEN`
  est ajouté au dépôt (l'identifiant de compte est dans `wrangler.jsonc`).

Le cache utilise `unstable_cache` plutôt que `"use cache"` : les Cache Components ne fonctionnent pas encore
sur le runtime Workers. Données complètes gardées une heure, incomplètes (limite d’API, erreurs) cinq minutes.

