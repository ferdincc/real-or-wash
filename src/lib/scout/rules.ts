import type { Pool, TokenSafety } from "@/lib/coingecko/normalize";
import { realityOf, type Reality } from "./reality";

/**
 * New-pool scout rules.
 *
 * Every pool gets a list of checks and a verdict:
 * - DROP:  at least one hard check failed (an obvious risk the data proves).
 * - WATCH: no hard failure, but a soft warning, or data CoinGecko did not report.
 * - PASS:  every check could be run and none failed or warned.
 *
 * Missing data never passes silently: an unknown value makes the pool WATCH,
 * and the check says which value was missing. All numbers in the details
 * come from the CoinGecko API response.
 */

export const SCOUT_RULES = {
  /** Hard: pools with less liquidity than this (USD) are dropped. */
  minLiquidityUsd: 10_000,
  /** Hard: top 10 holders owning more than this share of supply (%). */
  maxTop10HoldersPct: 50,
  /** Hard: fewer holders than this, while the pool trades (wash-trading signature). */
  minHolders: 50,
  /** Hard: developer wallet holding more than this share of supply (%). */
  maxDevHoldingPct: 10,
  /** Soft: GeckoTerminal score below this (0–100). */
  minGtScore: 50,
  /** Soft: 1h price change at or below this (%). */
  dumpH1Pct: -30,
  /** Soft: share of sells in the last hour, once there are enough transactions. */
  sellPressureShare: 0.75,
  sellPressureMinTxns: 30,
} as const;

export type ScoutRules = { [K in keyof typeof SCOUT_RULES]: number };

export type CheckStatus = "pass" | "fail" | "warn" | "unknown";
export type Severity = "hard" | "soft";
export type Verdict = "PASS" | "WATCH" | "DROP";

export type CheckId =
  | "LIQUIDITY"
  | "MINT_AUTHORITY"
  | "FREEZE_AUTHORITY"
  | "HONEYPOT"
  | "HOLDER_CONCENTRATION"
  | "FEW_HOLDERS"
  | "DEV_HOLDING"
  | "GT_SCORE"
  | "SOCIALS"
  | "PRICE_DUMP_1H"
  | "SELL_PRESSURE_1H";

export interface Check {
  id: CheckId;
  label: string;
  severity: Severity;
  status: CheckStatus;
  detail: string;
}

export interface ScoutResult {
  pool: Pool;
  token: TokenSafety | null;
  checks: Check[];
  verdict: Verdict;
  /** Short reasons for the verdict, e.g. failed or unknown checks. */
  reasons: string[];
  ageHours: number | null;
  /** How organic the activity looks (separate from the safety verdict). */
  reality: Reality;
  /** Other token addresses using the same symbol in this run (0 = none). */
  clones: number;
}

const usd = (n: number) =>
  n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(2)}M` : n >= 1_000 ? `$${(n / 1_000).toFixed(1)}K` : `$${n.toFixed(0)}`;
const pct = (n: number) => `${n.toFixed(1)}%`;

function check(id: CheckId, label: string, severity: Severity, status: CheckStatus, detail: string): Check {
  return { id, label, severity, status, detail };
}

export function poolAgeHours(pool: Pool, now: Date): number | null {
  if (!pool.createdAt) return null;
  const t = Date.parse(pool.createdAt);
  if (!Number.isFinite(t)) return null;
  return Math.max(0, (now.getTime() - t) / 3_600_000);
}

export function runChecks(pool: Pool, token: TokenSafety | null, r: ScoutRules = SCOUT_RULES): Check[] {
  const checks: Check[] = [];

  // --- hard checks ---
  const liq = pool.liquidityUsd;
  checks.push(
    liq === null
      ? check("LIQUIDITY", "Liquidity", "hard", "unknown", "CoinGecko reported no liquidity figure for this pool.")
      : liq < r.minLiquidityUsd
        ? check("LIQUIDITY", "Thin liquidity", "hard", "fail", `Liquidity is ${usd(liq)}, below ${usd(r.minLiquidityUsd)}.`)
        : check("LIQUIDITY", "Liquidity", "hard", "pass", `Liquidity is ${usd(liq)}.`),
  );

  const mint = token?.mintAuthority ?? null;
  checks.push(
    mint === null
      ? check("MINT_AUTHORITY", "Mint authority", "hard", "unknown", "Mint authority status not reported.")
      : mint
        ? check("MINT_AUTHORITY", "Mint authority live", "hard", "fail", "Mint authority is still set: new supply can be created.")
        : check("MINT_AUTHORITY", "Mint authority", "hard", "pass", "Mint authority is revoked."),
  );

  const freeze = token?.freezeAuthority ?? null;
  checks.push(
    freeze === null
      ? check("FREEZE_AUTHORITY", "Freeze authority", "hard", "unknown", "Freeze authority status not reported.")
      : freeze
        ? check("FREEZE_AUTHORITY", "Freeze authority live", "hard", "fail", "Freeze authority is still set: holder accounts can be frozen.")
        : check("FREEZE_AUTHORITY", "Freeze authority", "hard", "pass", "Freeze authority is revoked."),
  );

  // CoinGecko's honeypot scan does not cover Solana, so only a positive result is used.
  if (token?.honeypot === true) {
    checks.push(check("HONEYPOT", "Honeypot", "hard", "fail", "CoinGecko marks this token as a honeypot."));
  }

  const top10 = token?.top10HoldersPct ?? null;
  checks.push(
    top10 === null
      ? check("HOLDER_CONCENTRATION", "Holder concentration", "hard", "unknown", "Holder distribution not reported yet.")
      : top10 > r.maxTop10HoldersPct
        ? check("HOLDER_CONCENTRATION", "Concentrated holders", "hard", "fail", `Top 10 holders own ${pct(top10)} of supply (limit ${pct(r.maxTop10HoldersPct)}).`)
        : check("HOLDER_CONCENTRATION", "Holder concentration", "hard", "pass", `Top 10 holders own ${pct(top10)} of supply.`),
  );

  // Only a reported count is judged; an unknown count is already covered by holder concentration.
  const holders = token?.holderCount ?? null;
  if (holders !== null) {
    const v24 = pool.volumeUsd.h24;
    checks.push(
      holders < r.minHolders
        ? check("FEW_HOLDERS", "Very few holders", "hard", "fail", `Only ${holders} holders${v24 !== null ? ` for ${usd(v24)} of 24h volume` : ""} (minimum ${r.minHolders}).`)
        : check("FEW_HOLDERS", "Holder count", "hard", "pass", `${holders.toLocaleString("en-US")} holders.`),
    );
  }

  const dev = token?.devHoldingPct ?? null;
  checks.push(
    dev === null
      ? check("DEV_HOLDING", "Developer holding", "hard", "unknown", "Developer holding not reported.")
      : dev > r.maxDevHoldingPct
        ? check("DEV_HOLDING", "Large developer holding", "hard", "fail", `Developer wallet holds ${pct(dev)} of supply (limit ${pct(r.maxDevHoldingPct)}).`)
        : check("DEV_HOLDING", "Developer holding", "hard", "pass", `Developer wallet holds ${pct(dev)} of supply.`),
  );

  // --- soft checks ---
  const gt = token?.gtScore ?? null;
  checks.push(
    gt === null
      ? check("GT_SCORE", "GT Score", "soft", "unknown", "No GeckoTerminal score yet.")
      : gt < r.minGtScore
        ? check("GT_SCORE", "Low GT Score", "soft", "warn", `GeckoTerminal score is ${gt.toFixed(0)}/100 (below ${r.minGtScore}).`)
        : check("GT_SCORE", "GT Score", "soft", "pass", `GeckoTerminal score is ${gt.toFixed(0)}/100.`),
  );

  if (token) {
    checks.push(
      token.hasSocials
        ? check("SOCIALS", "Socials", "soft", "pass", "Token lists a website or social account (unvetted).")
        : check("SOCIALS", "No socials", "soft", "warn", "Token lists no website or social account."),
    );
  } else {
    checks.push(check("SOCIALS", "Socials", "soft", "unknown", "Token info unavailable."));
  }

  const h1 = pool.priceChange.h1;
  if (h1 !== null && h1 <= r.dumpH1Pct) {
    checks.push(check("PRICE_DUMP_1H", "Sharp 1h drop", "soft", "warn", `Price fell ${h1.toFixed(1)}% in the last hour.`));
  }

  const { buys, sells } = pool.txns.h1;
  if (buys !== null && sells !== null && buys + sells >= r.sellPressureMinTxns) {
    const share = sells / (buys + sells);
    if (share >= r.sellPressureShare) {
      checks.push(
        check("SELL_PRESSURE_1H", "Sell pressure (1h)", "soft", "warn", `${Math.round(share * 100)}% of ${buys + sells} transactions in the last hour were sells.`),
      );
    }
  }

  return checks;
}

export function verdictOf(checks: Check[]): { verdict: Verdict; reasons: string[] } {
  const failed = checks.filter((c) => c.status === "fail");
  if (failed.length > 0) return { verdict: "DROP", reasons: failed.map((c) => c.label) };
  const warned = checks.filter((c) => c.status === "warn");
  const unknown = checks.filter((c) => c.status === "unknown");
  if (warned.length > 0 || unknown.length > 0) {
    return {
      verdict: "WATCH",
      reasons: [...warned.map((c) => c.label), ...unknown.map((c) => `${c.label}: unknown`)],
    };
  }
  return { verdict: "PASS", reasons: [] };
}

export function scoutPool(pool: Pool, token: TokenSafety | null, now: Date, r: ScoutRules = SCOUT_RULES): ScoutResult {
  const checks = runChecks(pool, token, r);
  const { verdict, reasons } = verdictOf(checks);
  return { pool, token, checks, verdict, reasons, ageHours: poolAgeHours(pool, now), reality: realityOf(pool, token), clones: 0 };
}

const ORDER: Record<Verdict, number> = { PASS: 0, WATCH: 1, DROP: 2 };

/** PASS first, then WATCH, then DROP; within each, higher 24h volume first. */
export function sortResults(results: ScoutResult[]): ScoutResult[] {
  return [...results].sort(
    (a, b) => ORDER[a.verdict] - ORDER[b.verdict] || (b.pool.volumeUsd.h24 ?? -1) - (a.pool.volumeUsd.h24 ?? -1),
  );
}
