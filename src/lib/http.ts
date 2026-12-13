import "server-only";
import type { ApiError, ApiResult } from "./coingecko/client";

const STATUS: Record<ApiError["code"], number> = {
  MISSING_API_KEY: 500,
  UNAUTHORIZED: 502,
  RATE_LIMITED: 429,
  NOT_FOUND: 404,
  UPSTREAM_ERROR: 502,
  TIMEOUT: 504,
  NETWORK_ERROR: 502,
  INVALID_RESPONSE: 502,
};

/** Turn an ApiResult into a JSON Response. Never includes the API key. */
export function jsonFromResult<T>(result: ApiResult<T>): Response {
  if (result.ok) {
    return Response.json(
      { ok: true, fetchedAt: result.fetchedAt, source: "CoinGecko API", data: result.data },
      { headers: { "cache-control": "no-store" } },
    );
  }
  const headers: Record<string, string> = { "cache-control": "no-store" };
  if (result.error.retryAfterSeconds) headers["retry-after"] = String(result.error.retryAfterSeconds);
  return Response.json({ ok: false, error: result.error }, { status: STATUS[result.error.code], headers });
}
