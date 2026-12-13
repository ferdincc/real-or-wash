import type { NextRequest } from "next/server";
import { getTrendingPools, type TrendingDuration } from "@/lib/coingecko/solana";
import { detectUnusualActivity } from "@/lib/analysis/unusual";
import { jsonFromResult } from "@/lib/http";

const DURATIONS: TrendingDuration[] = ["5m", "1h", "6h", "24h"];

/**
 * GET /api/pools/trending?duration=1h
 * Trending Solana pools, normalized, each with its unusual-activity flags.
 */
export async function GET(req: NextRequest) {
  const d = req.nextUrl.searchParams.get("duration") as TrendingDuration | null;
  const duration = d && DURATIONS.includes(d) ? d : "24h";
  const result = await getTrendingPools(duration);
  if (!result.ok) return jsonFromResult(result);
  return jsonFromResult({
    ...result,
    data: result.data.map((pool) => ({ ...pool, flags: detectUnusualActivity(pool, new Date(result.fetchedAt)) })),
  });
}
