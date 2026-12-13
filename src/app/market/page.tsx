import Link from "next/link";
import { Suspense } from "react";
import { getNewPools, getTokenPrice, getTrendingPools, WSOL_MINT, type TrendingDuration } from "@/lib/coingecko/solana";
import { detectUnusualActivity } from "@/lib/analysis/unusual";
import { fmtPct, fmtTime, fmtUsd, pctClass } from "@/lib/format";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Attribution } from "@/components/Attribution";
import { ErrorState } from "@/components/ErrorState";
import { PoolsTable, type PoolRow } from "@/components/PoolsTable";
import { CardSkeleton, TableSkeleton } from "@/components/Skeletons";

type View = "trending" | "new";
const DURATIONS: TrendingDuration[] = ["5m", "1h", "6h", "24h"];

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function resolveParams(searchParams: SearchParams): Promise<{ view: View; duration: TrendingDuration }> {
  const sp = await searchParams;
  const view: View = sp.view === "new" ? "new" : "trending";
  const d = typeof sp.duration === "string" ? (sp.duration as TrendingDuration) : "24h";
  return { view, duration: DURATIONS.includes(d) ? d : "24h" };
}

export default function Home({ searchParams }: PageProps<"/market">) {
  return (
    <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-4 py-6 sm:px-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">Solana market overview</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Onchain pools, liquidity and volume from the CoinGecko API, with rule-based unusual-activity flags.
          </p>
          <p className="mt-1 text-sm">
            <Attribution />
          </p>
        </div>
        <AutoRefresh intervalSeconds={60} />
      </div>

      <section className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Suspense fallback={<CardSkeleton />}>
          <SolPriceCard />
        </Suspense>
        <Suspense
          fallback={
            <>
              <CardSkeleton />
              <CardSkeleton />
              <CardSkeleton />
            </>
          }
        >
          <SummaryCards searchParams={searchParams} />
        </Suspense>
      </section>

      <Suspense fallback={<div className="mb-4 h-9" />}>
        <ViewTabs searchParams={searchParams} />
      </Suspense>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="min-w-0 rounded-xl border border-zinc-800 bg-zinc-900/60 lg:col-span-2">
          <Suspense fallback={<TableSkeleton />}>
            <PoolsSection searchParams={searchParams} />
          </Suspense>
        </section>
        <aside className="min-w-0 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
          <h2 className="text-sm font-semibold text-zinc-100">Unusual activity</h2>
          <p className="mt-1 text-xs text-zinc-500">
            Rule-based flags computed from the pools on the left. Descriptive only, not a signal to trade.
          </p>
          <Suspense fallback={<div className="mt-4 h-40 animate-pulse rounded bg-zinc-800/60" />}>
            <UnusualPanel searchParams={searchParams} />
          </Suspense>
        </aside>
      </div>
    </main>
  );
}

/* ---------- data helpers ---------- */

async function loadRows(searchParams: SearchParams) {
  const { view, duration } = await resolveParams(searchParams);
  const result = view === "new" ? await getNewPools() : await getTrendingPools(duration);
  if (!result.ok) return { ...result, view, duration } as const;
  const now = new Date(result.fetchedAt);
  const rows: PoolRow[] = result.data.map((p) => ({ ...p, flags: detectUnusualActivity(p, now) }));
  return { ok: true as const, rows, fetchedAt: result.fetchedAt, view, duration };
}

/* ---------- sections ---------- */

async function SolPriceCard() {
  const res = await getTokenPrice(WSOL_MINT);
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
      <div className="text-xs uppercase tracking-wide text-zinc-500">SOL (wSOL onchain)</div>
      {res.ok ? (
        <>
          <div className="mt-2 text-2xl font-semibold tabular-nums text-zinc-50">{fmtUsd(res.data.priceUsd)}</div>
          <div className={`mt-1 text-xs tabular-nums ${pctClass(res.data.change24h)}`}>
            {fmtPct(res.data.change24h)} 24h
          </div>
        </>
      ) : (
        <p className="mt-2 text-sm text-rose-300">{res.error.message}</p>
      )}
    </div>
  );
}

async function SummaryCards({ searchParams }: { searchParams: SearchParams }) {
  const r = await loadRows(searchParams);
  if (!r.ok) return null;
  const totalVol = r.rows.reduce((s, p) => s + (p.volumeUsd.h24 ?? 0), 0);
  const totalLiq = r.rows.reduce((s, p) => s + (p.liquidityUsd ?? 0), 0);
  const flagged = r.rows.filter((p) => p.flags.length > 0).length;
  const label = r.view === "new" ? "new pools" : "trending pools";
  return (
    <>
      <SummaryCard title={`Flagged ${label}`} value={`${flagged} / ${r.rows.length}`} note="with ≥1 unusual-activity flag" />
      <SummaryCard title="Combined 24h volume" value={fmtUsd(totalVol, { compact: true })} note={`across ${label} shown`} />
      <SummaryCard title="Combined liquidity" value={fmtUsd(totalLiq, { compact: true })} note={`updated ${fmtTime(r.fetchedAt)}`} />
    </>
  );
}

function SummaryCard({ title, value, note }: { title: string; value: string; note: string }) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
      <div className="text-xs uppercase tracking-wide text-zinc-500">{title}</div>
      <div className="mt-2 text-2xl font-semibold tabular-nums text-zinc-50">{value}</div>
      <div className="mt-1 text-xs text-zinc-500">{note}</div>
    </div>
  );
}

async function ViewTabs({ searchParams }: { searchParams: SearchParams }) {
  const { view, duration } = await resolveParams(searchParams);
  const tab = (active: boolean) =>
    `rounded-md px-3 py-1.5 text-sm ${active ? "bg-violet-600 text-white" : "text-zinc-300 hover:bg-zinc-800"}`;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <Link href={`/market?view=trending&duration=${duration}`} className={tab(view === "trending")}>
        Trending pools
      </Link>
      <Link href="/market?view=new" className={tab(view === "new")}>
        New pools
      </Link>
      {view === "trending" && (
        <div className="ml-auto flex items-center gap-1 text-xs">
          <span className="mr-1 text-zinc-500">Trending window</span>
          {DURATIONS.map((d) => (
            <Link
              key={d}
              href={`/market?view=trending&duration=${d}`}
              className={`rounded px-2 py-1 ${d === duration ? "bg-zinc-700 text-white" : "text-zinc-400 hover:bg-zinc-800"}`}
            >
              {d}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

async function PoolsSection({ searchParams }: { searchParams: SearchParams }) {
  const r = await loadRows(searchParams);
  if (!r.ok) {
    return (
      <div className="p-4">
        <ErrorState error={r.error} title="Could not load Solana pools" />
      </div>
    );
  }
  return (
    <>
      <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
        <h2 className="text-sm font-semibold text-zinc-100">
          {r.view === "new" ? "Newest Solana pools" : `Trending Solana pools (${r.duration})`}
        </h2>
        <span className="text-xs text-zinc-500">Data as of {fmtTime(r.fetchedAt)} · click a row for details</span>
      </div>
      <PoolsTable rows={r.rows} fetchedAt={r.fetchedAt} />
    </>
  );
}

async function UnusualPanel({ searchParams }: { searchParams: SearchParams }) {
  const r = await loadRows(searchParams);
  if (!r.ok) return <p className="mt-4 text-sm text-zinc-500">Unavailable until pool data loads.</p>;
  const flagged = r.rows
    .filter((p) => p.flags.length > 0)
    .sort((a, b) => b.flags.length - a.flags.length)
    .slice(0, 8);
  if (flagged.length === 0) {
    return <p className="mt-4 text-sm text-zinc-400">No pools in this view match any rule right now.</p>;
  }
  return (
    <ul className="mt-4 space-y-3">
      {flagged.map((p) => (
        <li key={p.id} className="rounded-lg border border-zinc-800 bg-zinc-950/50 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-sm font-medium text-zinc-100">{p.name}</span>
            <span className="shrink-0 text-xs text-zinc-500">{p.dex ?? ""}</span>
          </div>
          <ul className="mt-2 space-y-1 text-xs">
            {p.flags.map((f) => (
              <li key={f.id} className="text-zinc-400">
                <span className="font-medium text-amber-300">{f.label}</span> — {f.detail}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
