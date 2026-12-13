import { getTokenPrice, WSOL_MINT } from "@/lib/coingecko/solana";
import { jsonFromResult } from "@/lib/http";

/**
 * First working CoinGecko call: onchain price of wrapped SOL.
 * GET /api/health
 */
export async function GET() {
  return jsonFromResult(await getTokenPrice(WSOL_MINT));
}
