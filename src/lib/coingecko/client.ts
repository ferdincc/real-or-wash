import "server-only";
import { io } from "next/cache";

/**
 * Server-only CoinGecko Pro API client.
 *
 * - The API key is read from process.env on the server and sent in the
 *   `x-cg-pro-api-key` header. It is never returned to the browser.
 * - Successful responses are cached in memory for a short TTL to respect
 *   rate limits. Failures are never cached.
 * - Every call returns a serializable Result instead of throwing, so pages
 *   and route handlers can show precise error states.
 */

const DEFAULT_BASE_URL = "https://pro-api.coingecko.com/api/v3";
const REQUEST_TIMEOUT_MS = 10_000;

export type ApiErrorCode =
  | "MISSING_API_KEY"
  | "UNAUTHORIZED"
  | "RATE_LIMITED"
  | "NOT_FOUND"
  | "UPSTREAM_ERROR"
  | "TIMEOUT"
  | "NETWORK_ERROR"
  | "INVALID_RESPONSE";

export interface ApiError {
  code: ApiErrorCode;
  message: string;
  status?: number;
  retryAfterSeconds?: number;
}

export type ApiResult<T> =
  | { ok: true; data: T; fetchedAt: string }
  | { ok: false; error: ApiError };

type Query = Record<string, string | number | boolean | undefined>;

interface CacheEntry {
  expiresAt: number;
  value: { data: unknown; fetchedAt: string };
}

const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<ApiResult<unknown>>>();

function buildUrl(path: string, query: Query = {}): string {
  const base = (process.env.COINGECKO_API_BASE_URL || DEFAULT_BASE_URL).replace(/\/$/, "");
  const url = new URL(base + path);
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }
  return url.toString();
}

function errorFromStatus(status: number, retryAfter: string | null): ApiError {
  if (status === 401 || status === 403) {
    return {
      code: "UNAUTHORIZED",
      status,
      message: "CoinGecko rejected the API key. Check COINGECKO_API_KEY in .env.local.",
    };
  }
  if (status === 404) {
    return { code: "NOT_FOUND", status, message: "The requested resource was not found." };
  }
  if (status === 429) {
    const seconds = retryAfter ? Number(retryAfter) : undefined;
    return {
      code: "RATE_LIMITED",
      status,
      retryAfterSeconds: Number.isFinite(seconds) ? seconds : undefined,
      message: "CoinGecko rate limit reached. Please wait a moment and refresh.",
    };
  }
  return {
    code: "UPSTREAM_ERROR",
    status,
    message: `CoinGecko returned HTTP ${status}.`,
  };
}

async function doFetch<T>(url: string, apiKey: string): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { accept: "application/json", "x-cg-pro-api-key": apiKey },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    if (name === "TimeoutError" || name === "AbortError") {
      return { ok: false, error: { code: "TIMEOUT", message: "CoinGecko did not respond in time." } };
    }
    return { ok: false, error: { code: "NETWORK_ERROR", message: "Could not reach CoinGecko." } };
  }

  if (!res.ok) {
    return { ok: false, error: errorFromStatus(res.status, res.headers.get("retry-after")) };
  }

  try {
    const data = (await res.json()) as T;
    return { ok: true, data, fetchedAt: new Date().toISOString() };
  } catch {
    return {
      ok: false,
      error: { code: "INVALID_RESPONSE", message: "CoinGecko returned a response that is not valid JSON." },
    };
  }
}

/**
 * GET a CoinGecko endpoint. `path` starts with "/", e.g. "/onchain/networks/solana/trending_pools".
 */
export async function cgGet<T>(path: string, query: Query = {}, ttlSeconds = 60): Promise<ApiResult<T>> {
  // Tell Next.js this is request-time IO (keeps it out of build-time prerendering).
  await io();

  const apiKey = process.env.COINGECKO_API_KEY;
  if (!apiKey) {
    return {
      ok: false,
      error: {
        code: "MISSING_API_KEY",
        message: "COINGECKO_API_KEY is not set. Copy .env.example to .env.local and add your key.",
      },
    };
  }

  const url = buildUrl(path, query);
  const now = Date.now();
  const hit = cache.get(url);
  if (hit && hit.expiresAt > now) {
    return { ok: true, data: hit.value.data as T, fetchedAt: hit.value.fetchedAt };
  }

  const pending = inFlight.get(url);
  if (pending) return pending as Promise<ApiResult<T>>;

  const promise = doFetch<T>(url, apiKey)
    .then((result) => {
      if (result.ok) {
        cache.set(url, {
          expiresAt: Date.now() + ttlSeconds * 1000,
          value: { data: result.data, fetchedAt: result.fetchedAt },
        });
      }
      return result;
    })
    .finally(() => inFlight.delete(url));

  inFlight.set(url, promise as Promise<ApiResult<unknown>>);
  return promise;
}
