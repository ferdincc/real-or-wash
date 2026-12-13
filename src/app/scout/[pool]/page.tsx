import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Attribution } from "@/components/Attribution";
import { ErrorState } from "@/components/ErrorState";
import { CardSkeleton, TableSkeleton } from "@/components/Skeletons";
import { RealityMeter, SignalBars } from "@/components/charts/Bars";
import { PriceVolumeChart } from "@/components/charts/PriceVolumeChart";
import { getPool, getPoolCandles, getTokenSafety } from "@/lib/coingecko/solana";
import { fmtPct, fmtTime, fmtUsd, pctClass } from "@/lib/format";
import { SCOUT_RULES, scoutPool, type Check, type Verdict } from "@/lib/scout/rules";
import { scoutedTokenAddress } from "@/lib/scout/run";
import { TIER_STYLE } from "@/lib/scout/tiers";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export default function PoolPage({ params }: PageProps<"/scout/[pool]">) {
  return (
    <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-4 py-6 sm:px-6">
      <Link href="/scout" className="text-xs text-zinc-400 hover:text-zinc-200">
        ← All new pools
      </Link>
      <Suspense
        fallback={
          <div className="mt-4 space-y-4">
            <CardSkeleton />
            <TableSkeleton rows={5} />
          </div>
        }
      >
        <PoolBody params={params} />
      </Suspense>
    </main>
  );
}

const VERDICT_STYLE: Record<Verdict, string> = {
  PASS: "text-emerald-300 ring-emerald-500/30 bg-emerald-500/10",
  WATCH: "text-amber-300 ring-amber-500/30 bg-amber-500/10",
  DROP: "text-rose-300 ring-rose-500/30 bg-rose-500/10",
};
const STATUS_ICON: Record<Check["status"], { icon: string; cls: string; word: string }> = {
  pass: { icon: "✓", cls: "text-emerald-400", word: "pass" },
  fail: { icon: "✕", cls: "text-rose-400", word: "fail" },
  warn: { icon: "!", cls: "text-amber-300", word: "warning" },
  unknown: { icon: "?", cls: "text-zinc-500", word: "not reported" },
};

async function PoolBody({ params }: { params: Promise<{ pool: string }> }) {
  const { pool: address } = await params;
  if (!BASE58.test(address)) notFound();

  const [poolRes, candlesRes] = await Promise.all([getPool(address), getPoolCandles(address)]);
  if (!poolRes.ok) {
    if (poolRes.error.code === "NOT_FOUND") notFound();
    return (
      <div className="mt-4">
        <ErrorState error={poolRes.error} title="Could not load this pool" />
      </div>
    );
  }
  const pool = poolRes.data;
  const tokenAddr = scoutedTokenAddress(pool);
  const tokenRes = tokenAddr ? await getTokenSafety(tokenAddr) : null;
  const token = tokenRes?.ok ? tokenRes.data : null;
  const r = scoutPool(pool, token, new Date(poolRes.fetchedAt), SCOUT_RULES);
  const tier = TIER_STYLE[r.reality.tier];
  const img = pool.baseToken?.imageUrl?.startsWith("https://") ? pool.baseToken.imageUrl : null;
  const age = r.ageHours === null ? "—" : r.ageHours < 1 ? `${Math.max(1, Math.round(r.ageHours * 60))}m` : r.ageHours < 48 ? `${Math.round(r.ageHours)}h` : `${Math.round(r.ageHours / 24)}d`;

  return (
    <>
      <header className="mt-4 flex flex-wrap items-start justify-between gap-6">
        <div className="flex min-w-0 items-center gap-4">
          {img ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={img} alt="" className="h-14 w-14 shrink-0 rounded-full bg-zinc-800" />
          ) : (
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-zinc-400">{(pool.baseToken?.symbol ?? "?").slice(0, 2)}</div>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-semibold tracking-tight text-zinc-50 sm:text-3xl">{pool.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
              <span className={`rounded px-1.5 py-0.5 font-semibold ring-1 ${VERDICT_STYLE[r.verdict]}`}>Safety {r.verdict}</span>
              <span>{pool.dex ?? "—"}</span>
              <span>· {age} old</span>
              <span>· data as of {fmtTime(poolRes.fetchedAt)}</span>
              <Attribution className="text-sm" />
            </div>
          </div>
        </div>
        <div className="w-full max-w-xs rounded-xl border bg-zinc-900/60 p-4" style={{ borderColor: `${tier.color}55` }}>
          <div className="text-xs uppercase tracking-wide text-zinc-500">Reality score</div>
          <div className="mt-1 text-4xl font-semibold tabular-nums text-zinc-50">
            {r.reality.score ?? "—"}
            <span className="text-base text-zinc-500">/100</span>
          </div>
          <div className="mt-2">
            <RealityMeter reality={r.reality} />
          </div>
          {r.reality.notes.map((n) => (
            <p key={n} className="mt-2 text-[11px] text-rose-300">
              {n}
            </p>
          ))}
        </div>
      </header>

      <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Fact label="Liquidity" value={fmtUsd(pool.liquidityUsd, { compact: true })} />
        <Fact label="Volume 24h" value={fmtUsd(pool.volumeUsd.h24, { compact: true })} />
        <Fact label="Price change 24h" value={fmtPct(pool.priceChange.h24)} cls={pctClass(pool.priceChange.h24)} />
        <Fact label="Trades 24h" value={pool.txns.h24.buys !== null && pool.txns.h24.sells !== null ? (pool.txns.h24.buys + pool.txns.h24.sells).toLocaleString("en-US") : "—"} />
        <Fact label="Unique traders 24h" value={pool.traders24h.unique?.toLocaleString("en-US") ?? "—"} />
        <Fact label="Holders" value={token?.holderCount?.toLocaleString("en-US") ?? "—"} />
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <h2 className="text-sm font-semibold text-zinc-100">Last 24 hours</h2>
            <p className="mb-3 mt-0.5 text-xs text-zinc-500">Close price and USD volume, 15-minute candles, UTC.</p>
            {candlesRes.ok ? (
              <PriceVolumeChart candles={candlesRes.data.map(({ t, c, v }) => ({ t, c, v }))} />
            ) : (
              <ErrorState error={candlesRes.error} title="Could not load price history" />
            )}
          </section>
          <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <h2 className="text-sm font-semibold text-zinc-100">Why the reality score is {r.reality.score ?? "unknown"}</h2>
            <p className="mb-4 mt-0.5 text-xs text-zinc-500">Each bar is one signal, 0 to 1. The score is their weighted average{r.reality.notes.length > 0 ? ", then capped (see the note by the score)" : ""}.</p>
            <SignalBars reality={r.reality} />
          </section>
        </div>
        <aside className="min-w-0 space-y-6">
          <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <h2 className="text-sm font-semibold text-zinc-100">Safety checks</h2>
            <ul className="mt-3 space-y-2.5 text-xs">
              {r.checks.map((c) => (
                <li key={c.id} className="flex gap-2">
                  <span className={`w-3 shrink-0 text-center font-bold ${STATUS_ICON[c.status].cls}`} aria-label={STATUS_ICON[c.status].word}>
                    {STATUS_ICON[c.status].icon}
                  </span>
                  <span className="text-zinc-400">
                    <span className="font-medium text-zinc-100">{c.label}</span> <span className="text-zinc-600">· {c.severity}</span>
                    <br />
                    {c.detail}
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 text-xs">
            <h2 className="text-sm font-semibold text-zinc-100">Onchain</h2>
            <dl className="mt-3 space-y-2 text-zinc-400">
              <div>
                <dt className="text-zinc-500">Pool</dt>
                <dd className="break-all font-mono text-[11px] text-zinc-300">{pool.address}</dd>
              </div>
              {token && (
                <div>
                  <dt className="text-zinc-500">Token</dt>
                  <dd className="break-all font-mono text-[11px] text-zinc-300">{token.address}</dd>
                </div>
              )}
            </dl>
            <div className="mt-3 flex flex-wrap gap-3 text-violet-300">
              <a href={`https://www.geckoterminal.com/solana/pools/${pool.address}`} target="_blank" rel="noreferrer" className="hover:underline">
                GeckoTerminal ↗
              </a>
              {token && (
                <a href={`https://solscan.io/token/${token.address}`} target="_blank" rel="noreferrer" className="hover:underline">
                  Solscan ↗
                </a>
              )}
            </div>
            <p className="mt-3 text-zinc-500">Descriptive only, not a signal to trade.</p>
          </section>
        </aside>
      </div>
    </>
  );
}

function Fact({ label, value, cls = "text-zinc-50" }: { label: string; value: string; cls?: string }) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
      <div className="text-[11px] uppercase tracking-wide text-zinc-500">{label}</div>
      <div className={`mt-1 text-lg font-semibold tabular-nums ${cls}`}>{value}</div>
    </div>
  );
}
