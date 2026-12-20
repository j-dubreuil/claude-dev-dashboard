# Consignes pour Claude

## Skills de développement (à utiliser pour chaque développement)

Les plugins sont déclarés dans `.claude/settings.json` ; `find-skills` est dans `.claude/skills/`.

1. **grill-me** : avant d'écrire du code pour une fonctionnalité ou un changement non trivial, utiliser le skill `grilling` (plugin `mattpocock-skills` ; l'utilisateur peut aussi taper `/grill-me`) pour interroger l'utilisateur jusqu'à ce que le plan soit clair et partagé.
2. **ponytail** : pendant toute l'implémentation, appliquer le skill `ponytail` (niveau `full`) : la plus petite modification complète, YAGNI, bibliothèque standard d'abord, pas d'abstraction non demandée. Relire avec `/ponytail-review`.
3. **find-skills** : quand aucun skill installé ne couvre un besoin, utiliser `find-skills` pour en chercher un.
