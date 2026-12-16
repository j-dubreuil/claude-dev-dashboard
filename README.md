# Mes développements · Atelier Claude

Tableau de bord Next.js (hébergé sur Vercel) qui centralise l'état des projets développés avec Claude :
activité sur 12 semaines (commits co-écrits par Claude vs autres), langages, CI GitHub Actions,
pull requests, issues, dernières versions, déploiements Vercel et alertes.

## Variables d'environnement

| Variable | Rôle |
|---|---|
| `GITHUB_OWNER` | Compte GitHub à suivre (défaut : `j-dubreuil`) |
| `GITHUB_TOKEN` | Recommandé. Jeton « fine-grained » en lecture seule (Contents, Metadata, Pull requests, Actions). Donne accès aux dépôts privés et lève la limite de 60 requêtes/heure. |
| `VERCEL_TOKEN`, `VERCEL_TEAM_ID`, `VERCEL_TEAM_SLUG` | Optionnel : état des déploiements Vercel de chaque projet. |
| `CRON_SECRET` | Protège `/api/refresh`, appelée toutes les heures par Vercel Schedules. |

## Personnaliser

`src/config/projects.ts` : plateforme, statut, notes, masquer un dépôt.

## Développement

```bash
npm install
DASHBOARD_DEMO=1 npm run dev   # données fictives, sans appel à GitHub
npm run dev                    # vraies données (GITHUB_TOKEN conseillé)
```

## Déploiement

Projet Vercel `claude-dev-dashboard` (équipe j-dubreuil's projects), relié à ce dépôt :
chaque push sur `main` déploie en production. L'actualisation horaire est déclarée dans `vercel.json` (`schedules`).
