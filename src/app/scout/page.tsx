import Link from "next/link";
import { Suspense } from "react";
import { Attribution } from "@/components/Attribution";
import { AutoRefresh } from "@/components/AutoRefresh";
import { CopyBrief } from "@/components/CopyBrief";
import { ErrorState } from "@/components/ErrorState";
import { CardSkeleton, TableSkeleton } from "@/components/Skeletons";
import { RealityMeter, ReasonBars, TierBar } from "@/components/charts/Bars";
import { VolumeHoldersScatter, type ScatterPoint } from "@/components/charts/VolumeHoldersScatter";
import { buildBrief, countBy, summarize } from "@/lib/scout/brief";
import { REALITY, type RealityTier } from "@/lib/scout/reality";
import type { ScoutResult, Verdict } from "@/lib/scout/rules";
import { AGE_OPTIONS, LIQUIDITY_OPTIONS, parseScoutParams, runScout, type ScoutRun } from "@/lib/scout/run";
import { TIER_STYLE } from "@/lib/scout/tiers";
import { fmtTime, fmtUsd } from "@/lib/format";

type SP = Record<string, string | string[] | undefined>;
const SHOWS = ["all", "organic", "wash", "onesided", "pass", "drop"] as const;
type Show = (typeof SHOWS)[number];

function parseShow(sp: SP): Show {
  return (SHOWS as readonly string[]).includes(String(sp.show)) ? (sp.show as Show) : "all";
}

export default function ScoutPage({ searchParams }: PageProps<"/scout">) {
  return (
    <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-4 py-6 sm:px-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-3xl">
          <div className="text-xs font-medium uppercase tracking-widest text-violet-300">Solana new pools · live CoinGecko data</div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-zinc-50 sm:text-4xl">
            Real or <span className="text-rose-400">Wash</span>?
          </h1>
          <p className="mt-2 text-sm text-zinc-400">
            New Solana pools often show millions in volume with almost nobody holding the token. This scores how organic
            each pool&apos;s activity looks, runs safety checks on the token, and shows the evidence behind every call.
          </p>
        </div>
        <AutoRefresh intervalSeconds={60} />
      </div>
      <Suspense fallback={<ScoutSkeleton />}>
        <ScoutBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

function ScoutSkeleton() {
  return (
    <>
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
      <TableSkeleton />
    </>
  );
}

const VERDICT_STYLE: Record<Verdict, string> = {
  PASS: "text-emerald-300 ring-emerald-500/30",
  WATCH: "text-amber-300 ring-amber-500/30",
  DROP: "text-rose-300 ring-rose-500/30",
};
const VERDICT_ICON: Record<Verdict, string> = { PASS: "✓", WATCH: "!", DROP: "✕" };

function byScore(a: ScoutResult, b: ScoutResult) {
  return (b.reality.score ?? -1) - (a.reality.score ?? -1) || (b.pool.volumeUsd.h24 ?? 0) - (a.pool.volumeUsd.h24 ?? 0);
}

async function ScoutBody({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const opts = parseScoutParams(sp);
  const show = parseShow(sp);
  const run = await runScout(opts);

  if (!run.ok) return <ErrorState error={run.error} title="Could not run the scout" />;

  const s = summarize(run.results);
  const dropReasons = countBy(run.results.filter((r) => r.verdict === "DROP").flatMap((r) => r.reasons)).slice(0, 6);
  const filtered = run.results.filter((r) =>
    show === "organic" ? r.reality.tier === "ORGANIC"
    : show === "wash" ? r.reality.tier === "WASH"
    : show === "onesided" ? r.reality.oneSided
    : show === "pass" ? r.verdict === "PASS"
    : show === "drop" ? r.verdict === "DROP"
    : true,
  );
  const visible = [...filtered].sort(byScore);

  const points: ScatterPoint[] = run.results
    .filter((r) => r.token?.holderCount != null && (r.pool.volumeUsd.h24 ?? 0) > 0)
    .map((r) => ({
      id: r.pool.id,
      name: r.pool.name,
      holders: Math.max(1, r.token!.holderCount!),
      volume: r.pool.volumeUsd.h24!,
      tier: r.reality.tier,
      score: r.reality.score,
      href: `/scout/${r.pool.address}`,
    }));

  const href = (patch: Partial<{ age: number; minLiq: number; show: Show }>) => {
    const q = new URLSearchParams({
      age: String(patch.age ?? opts.maxAgeHours),
      minLiq: String(patch.minLiq ?? opts.minLiquidityUsd),
      show: patch.show ?? show,
    });
    return `/scout?${q}`;
  };
  const chip = (active: boolean) => `rounded-md px-2.5 py-1 ${active ? "bg-zinc-700 text-white" : "text-zinc-400 hover:bg-zinc-800"}`;
  const showLabel: Record<Show, string> = {
    all: `All (${run.results.length})`,
    organic: `Looks organic (${s.tiers.ORGANIC})`,
    wash: `Wash signals (${s.tiers.WASH})`,
    onesided: `One-sided buying (${s.oneSided.count})`,
    pass: `Safety pass (${s.verdicts.PASS})`,
    drop: `Safety drop (${s.verdicts.DROP})`,
  };

  return (
    <>
      <p className="mb-2 text-right text-sm">
        <Attribution />
      </p>
      {/* Headline numbers */}
      <section className="mb-6 grid gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-rose-500/30 bg-gradient-to-br from-rose-500/10 via-zinc-900/60 to-zinc-900/60 p-5 lg:col-span-2">
          <div className="text-xs uppercase tracking-wide text-zinc-400">Volume in pools where almost nobody sells</div>
          <div className="mt-2 flex items-baseline gap-3">
            <span className="text-5xl font-semibold tabular-nums text-zinc-50">{s.oneSided.volumeShare === null ? "—" : `${Math.round(s.oneSided.volumeShare * 100)}%`}</span>
            <span className="text-sm text-zinc-400">
              of {fmtUsd(s.totalVolume, { compact: true })} traded in the last 24h across {run.results.length} new pools
            </span>
          </div>
          <p className="mt-2 text-xs text-zinc-400">
            {s.oneSided.count} pools with {REALITY.oneSided.minBuyers}+ buying wallets and fewer than {REALITY.oneSided.maxSellerRatio * 100} sellers per 100 buyers.
            Raw wallet counts, not the score.
          </p>
          <div className="mt-4">
            <TierBar counts={s.tiers} />
          </div>
        </div>
        <Stat title="Look organic" value={String(s.tiers.ORGANIC)} note={`reality score ≥ 70 · ${fmtUsd(s.organicVolume, { compact: true })} volume`} />
        <Stat
          title="Pass every safety check"
          value={String(s.verdicts.PASS)}
          note={`${s.verdicts.DROP} dropped, ${s.verdicts.WATCH} to watch · as of ${fmtTime(run.fetchedAt)}`}
        />
      </section>

      {/* Charts */}
      <section className="mb-6 grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 lg:col-span-2">
          <h2 className="text-sm font-semibold text-zinc-100">Volume vs holders</h2>
          <p className="mb-3 mt-0.5 text-xs text-zinc-500">
            Each mark is a pool. Top-left means big volume with almost no holders. Pools flagged for one-sided buying can sit further right.
          </p>
          <VolumeHoldersScatter points={points} washHolderLine={run.rules.minHolders} hidden={run.results.length - points.length} />
        </div>
        <div className="min-w-0 space-y-4">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <h2 className="text-sm font-semibold text-zinc-100">Why pools were dropped</h2>
            <p className="mb-3 mt-0.5 text-xs text-zinc-500">Hard safety checks failed. One pool can fail several.</p>
            <ReasonBars items={dropReasons} />
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <h2 className="text-sm font-semibold text-zinc-100">Copycat names</h2>
            <p className="mt-0.5 text-xs text-zinc-500">Symbols launched by more than one token in this run.</p>
            {s.clones.length === 0 ? (
              <p className="mt-3 text-sm text-zinc-400">None in this run.</p>
            ) : (
              <ul className="mt-3 flex flex-wrap gap-2">
                {s.clones.map(([sym, n]) => (
                  <li key={sym} className="rounded-md bg-zinc-800 px-2 py-1 text-xs text-zinc-200">
                    {sym} <span className="text-zinc-500">×{n}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* Filters */}
      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
        <div className="flex flex-wrap items-center gap-1">
          {SHOWS.map((v) => (
            <Link key={v} scroll={false} href={href({ show: v })} className={chip(show === v)}>
              {showLabel[v]}
            </Link>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <span className="mr-1 text-zinc-500">Launched within</span>
          {AGE_OPTIONS.map((a) => (
            <Link key={a} scroll={false} href={href({ age: a })} className={chip(opts.maxAgeHours === a)}>
              {a}h
            </Link>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <span className="mr-1 text-zinc-500">Min liquidity</span>
          {LIQUIDITY_OPTIONS.map((l) => (
            <Link key={l} scroll={false} href={href({ minLiq: l })} className={chip(opts.minLiquidityUsd === l)}>
              {fmtUsd(l, { compact: true })}
            </Link>
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="min-w-0 space-y-2 lg:col-span-2">
          {visible.length === 0 ? (
            <p className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-6 text-center text-sm text-zinc-400">No pools in this group for this run.</p>
          ) : (
            visible.map((r) => <PoolCard key={r.pool.id} r={r} />)
          )}
          {run.tokenErrors > 0 && (
            <p className="text-xs text-zinc-500">Token info could not be loaded for {run.tokenErrors} token(s); their checks show as unknown.</p>
          )}
        </section>
        <aside className="min-w-0 space-y-4">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <CopyBrief text={buildBrief(run)} />
          </div>
          <MethodCard run={run} />
        </aside>
      </div>
    </>
  );
}

function Stat({ title, value, note }: { title: string; value: string; note: string }) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
      <div className="text-xs uppercase tracking-wide text-zinc-500">{title}</div>
      <div className="mt-2 text-4xl font-semibold tabular-nums text-zinc-50">{value}</div>
      <div className="mt-2 text-xs text-zinc-500">{note}</div>
    </div>
  );
}

function ageLabel(h: number | null) {
  if (h === null) return "—";
  return h < 1 ? `${Math.max(1, Math.round(h * 60))}m` : `${Math.round(h)}h`;
}

function PoolCard({ r }: { r: ScoutResult }) {
  const p = r.pool;
  const img = p.baseToken?.imageUrl?.startsWith("https://") ? p.baseToken.imageUrl : null;
  const tier: RealityTier = r.reality.tier;
  return (
    <Link
      href={`/scout/${p.address}`}
      className="group flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 px-4 py-3 transition hover:border-zinc-600 hover:bg-zinc-900"
      style={{ boxShadow: `inset 3px 0 0 ${TIER_STYLE[tier].color}` }}
    >
      {img ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={img} alt="" className="h-9 w-9 shrink-0 rounded-full bg-zinc-800" loading="lazy" />
      ) : (
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-xs text-zinc-500">
          {(p.baseToken?.symbol ?? "?").slice(0, 2)}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-medium text-zinc-100">{p.name}</span>
          <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ring-1 ${VERDICT_STYLE[r.verdict]}`}>
            {VERDICT_ICON[r.verdict]} {r.verdict}
          </span>
          {r.reality.oneSided && (
            <span className="hidden shrink-0 rounded bg-rose-500/10 px-1.5 py-0.5 text-[10px] tabular-nums text-rose-300 sm:inline">
              {p.traders24h.buyers?.toLocaleString("en-US")} bought, {p.traders24h.sellers} sold
            </span>
          )}
          {r.clones > 0 && <span className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300">+{r.clones} same name</span>}
        </div>
        <div className="mt-0.5 truncate text-xs text-zinc-500">
          {p.dex ?? "—"} · {ageLabel(r.ageHours)} old · {r.verdict === "PASS" ? "passed every safety check" : r.reasons.slice(0, 2).join(" · ")}
        </div>
      </div>
      <div className="hidden shrink-0 grid-cols-3 gap-4 text-right text-xs tabular-nums md:grid">
        <Metric label="Liquidity" value={fmtUsd(p.liquidityUsd, { compact: true })} />
        <Metric label="Vol 24h" value={fmtUsd(p.volumeUsd.h24, { compact: true })} />
        <Metric label="Holders" value={r.token?.holderCount != null ? r.token.holderCount.toLocaleString("en-US") : "—"} />
      </div>
      <RealityMeter reality={r.reality} compact />
      <span className="text-zinc-600 transition group-hover:translate-x-0.5 group-hover:text-zinc-300">›</span>
    </Link>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="w-16">
      <div className="text-zinc-500">{label}</div>
      <div className="text-zinc-100">{value}</div>
    </div>
  );
}

function MethodCard({ run }: { run: Extract<ScoutRun, { ok: true }> }) {
  const r = run.rules;
  const w = REALITY.weights;
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 text-xs text-zinc-400">
      <h2 className="text-sm font-semibold text-zinc-100">How it decides</h2>
      <h3 className="mt-3 font-medium text-zinc-200">Reality score (0–100)</h3>
      <ul className="mt-1 space-y-0.5">
        <li>Seller balance · {w.sellerBalance}: selling vs buying wallets</li>
        <li>Average trade · {w.tradeSize}: volume per trade</li>
        <li>Holder retention · {w.holderRetention}: holders vs traders</li>
        <li>Supply spread · {w.concentration}: top 10 holders&apos; share</li>
        <li>Developer holding · {w.devHolding}</li>
      </ul>
      <p className="mt-1 text-zinc-500">≥ 70 looks organic (needs 70% of signals reported), 40–69 mixed, below 40 wash signals. Unreported signals are skipped and the coverage is shown.</p>
      <p className="mt-1 text-zinc-500">
        One-sided buying ({REALITY.oneSided.minBuyers}+ buyers, under {REALITY.oneSided.maxSellerRatio * 100} sellers per 100) caps the score at {REALITY.oneSided.capScore}. It is a pattern, not proof of who is behind it.
      </p>
      <h3 className="mt-3 font-medium text-zinc-200">Safety checks</h3>
      <ul className="mt-1 space-y-0.5">
        <li><span className="text-rose-300">Drop</span> · liquidity below {fmtUsd(r.minLiquidityUsd, { compact: true })}, mint or freeze authority live, fewer than {r.minHolders} holders, top 10 over {r.maxTop10HoldersPct}%, developer over {r.maxDevHoldingPct}%</li>
        <li><span className="text-amber-300">Watch</span> · GT Score below {r.minGtScore}, no socials, sharp 1h drop, heavy 1h selling, or data not reported</li>
      </ul>
      <p className="mt-3 text-zinc-500">
        Data: CoinGecko onchain megafilter (pools from the last {run.maxAgeHours}h, 20+ trades, ≥ {fmtUsd(r.minLiquidityUsd, { compact: true })} liquidity) and token info. Descriptive only, not a signal to trade.
      </p>
    </div>
  );
}
