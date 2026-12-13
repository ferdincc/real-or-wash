import type { NextRequest } from "next/server";
import { parseScoutParams, runScout } from "@/lib/scout/run";
import { buildBrief } from "@/lib/scout/brief";

/**
 * GET /api/scout?age=24&minLiq=10000            → JSON: every pool with its checks and verdict
 * GET /api/scout?age=24&minLiq=10000&format=brief → text/plain daily brief
 */
export async function GET(req: NextRequest) {
  const sp = Object.fromEntries(req.nextUrl.searchParams.entries());
  const opts = parseScoutParams(sp);
  const run = await runScout(opts);
  const headers = { "cache-control": "no-store" };

  if (!run.ok) {
    const status = run.error.code === "RATE_LIMITED" ? 429 : run.error.code === "MISSING_API_KEY" ? 500 : 502;
    return Response.json({ ok: false, error: run.error }, { status, headers });
  }

  if (sp.format === "brief") {
    const text = buildBrief({ ...run, appUrl: req.nextUrl.origin });
    return new Response(text, { headers: { ...headers, "content-type": "text/plain; charset=utf-8" } });
  }

  return Response.json(
    {
      ok: true,
      source: "CoinGecko API",
      fetchedAt: run.fetchedAt,
      maxAgeHours: run.maxAgeHours,
      rules: run.rules,
      tokenErrors: run.tokenErrors,
      results: run.results.map((r) => ({
        verdict: r.verdict,
        reasons: r.reasons,
        reality: r.reality,
        clones: r.clones,
        traders24h: r.pool.traders24h,
        pool: { name: r.pool.name, address: r.pool.address, dex: r.pool.dex, liquidityUsd: r.pool.liquidityUsd, volumeUsd24h: r.pool.volumeUsd.h24, createdAt: r.pool.createdAt },
        token: r.token,
        checks: r.checks,
      })),
    },
    { headers },
  );
}
