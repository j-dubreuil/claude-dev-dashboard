import { buildProject } from "@/lib/dashboard";
import type { GhRepo } from "@/lib/github";
import type { Deployment } from "@/lib/types";

/**
 * Usage interne (Cloudflare Workers) : collecte les données GitHub d'un seul dépôt,
 * appelée par le Worker lui-même pour rester sous la limite de sous-requêtes par invocation.
 * Protégée par CRON_SECRET.
 */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const body = (await request.json()) as {
    repo: GhRepo;
    now: number;
    weekStarts: string[];
    deployments: [string, Deployment][] | null;
  };
  const errors: string[] = [];
  const project = await buildProject(
    body.repo,
    body.now,
    body.weekStarts.map((d) => new Date(d)),
    body.deployments ? new Map(body.deployments) : null,
    errors,
  );
  return Response.json({ project, errors });
}
