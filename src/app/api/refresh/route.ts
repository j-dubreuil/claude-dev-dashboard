import { revalidateTag } from "next/cache";
import { getDashboard } from "@/lib/dashboard";

/**
 * Appelée toutes les heures par Vercel Schedules (voir vercel.json).
 * Protégée par CRON_SECRET : Vercel envoie « Authorization: Bearer <CRON_SECRET> ».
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
