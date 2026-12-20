export const LANG_COLORS: Record<string, string> = {
  TypeScript: "#338ced",
  Swift: "#e76624",
  JavaScript: "#d28e05",
  Kotlin: "#9887ef",
  HTML: "#e24d8b",
  PHP: "#00a888",
  CSS: "#0aac23",
  Python: "#eb6263",
};
export const OTHER_COLOR = "#7d8490";
export const langColor = (l: string | null | undefined) => (l && LANG_COLORS[l]) || OTHER_COLOR;

export const SERIES = { claude: "var(--serie-claude)", human: "var(--serie-human)" };

const rtf = new Intl.RelativeTimeFormat("fr", { numeric: "auto" });
export function relative(iso: string | null | undefined, now: number) {
  if (!iso) return "—";
  const diff = (new Date(iso).getTime() - now) / 1000;
  const abs = Math.abs(diff);
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), "day");
  if (abs < 86400 * 365) return rtf.format(Math.round(diff / (86400 * 30)), "month");
  return rtf.format(Math.round(diff / (86400 * 365)), "year");
}

export function shortDate(iso: string) {
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

export function pct(part: number, total: number) {
  return total ? Math.round((part / total) * 100) : 0;
}
