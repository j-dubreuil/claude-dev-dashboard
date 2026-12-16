import type { ProjectStatus } from "@/lib/types";

/**
 * Informations saisies à la main, que GitHub ne connaît pas.
 * La clé est le nom du dépôt GitHub. Tout est optionnel.
 */
export interface ProjectOverride {
  /** Nom affiché à la place du nom du dépôt */
  title?: string;
  /** Plateforme cible : Web, Android, iOS, WordPress… */
  platform?: string;
  /** Statut forcé (sinon déduit de l'activité) */
  status?: ProjectStatus;
  /** Note libre affichée sur la carte */
  notes?: string;
  /** Masquer ce dépôt du tableau de bord */
  hidden?: boolean;
  /** Nom du projet Vercel s'il diffère du nom du dépôt */
  vercelProject?: string;
}

export const OWNER = process.env.GITHUB_OWNER ?? "j-dubreuil";

export const PROJECTS: Record<string, ProjectOverride> = {
  "j-dubreuil": { hidden: true },
  BibleApp: { platform: "iOS" },
  "BibleApp-Android": { platform: "Android" },
  "BibleApp-PWA": { platform: "Web (PWA)" },
  "WP_CPTS_Coteaux_Rhodaniens": { platform: "WordPress" },
};

/** Plateforme déduite du langage principal quand rien n'est saisi. */
export function platformFor(language: string | null): string {
  switch (language) {
    case "Kotlin":
    case "Java":
      return "Android";
    case "Swift":
    case "Objective-C":
      return "iOS / macOS";
    case "PHP":
      return "Web (PHP)";
    case "Python":
      return "Python";
    case "TypeScript":
    case "JavaScript":
    case "HTML":
    case "CSS":
    case "Vue":
    case "Svelte":
      return "Web";
    default:
      return language ?? "—";
  }
}
