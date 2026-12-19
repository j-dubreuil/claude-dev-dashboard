import { revalidateTag } from "next/cache";
import { getDashboard } from "@/lib/dashboard";

/**
 * Appelée toutes les heures par Vercel Schedules (voir vercel.json)
 * et par la tâche planifiée du Worker Cloudflare (voir worker.ts et wrangler.jsonc).
 * Protégée par CRON_SECRET : Vercel et le Worker envoient « Authorization: Bearer <CRON_SECRET> ».
 */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  revalidateTag("github", "max");
  const data = await getDashboard(); // préchauffe le cache
  return Response.json({ ok: true, projects: data.projects.length, generatedAt: data.generatedAt });
}
