// Point d'entrée du Worker : le serveur Next.js (OpenNext) + l'actualisation horaire.
// @ts-expect-error -- généré par `opennextjs-cloudflare build`
import handler from "./.open-next/worker.js";

interface Env {
  CRON_SECRET?: string;
  [key: string]: unknown;
}

export default {
  fetch: handler.fetch,

  /** Tâche planifiée (voir « triggers.crons » dans wrangler.jsonc) : équivalent de Vercel Schedules. */
  async scheduled(_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
    const request = new Request("https://claude-dev-dashboard.internal/api/refresh", {
      method: "POST",
      headers: { authorization: `Bearer ${env.CRON_SECRET ?? ""}` },
    });
    ctx.waitUntil(handler.fetch(request, env, ctx));
  },
};
