"use client";

import { useMemo, useState } from "react";
import type { Pool } from "@/lib/coingecko/normalize";
import type { Flag } from "@/lib/analysis/unusual";
import { fmtAge, fmtPct, fmtRatio, fmtUsd, pctClass } from "@/lib/format";

export type PoolRow = Pool & { flags: Flag[] };

type SortKey = "rank" | "liquidity" | "volume" | "h1" | "h24" | "turnover" | "flags";

const COLUMNS: { key: SortKey; label: string; className?: string }[] = [
  { key: "rank", label: "#" },
  { key: "liquidity", label: "Liquidity" },
  { key: "volume", label: "Vol 24h" },
  { key: "h1", label: "1h", className: "hidden sm:table-cell" },
  { key: "h24", label: "24h" },
  { key: "turnover", label: "Vol/Liq", className: "hidden md:table-cell" },
  { key: "flags", label: "Flags" },
];

function sortValue(row: PoolRow, key: SortKey, index: number): number | null {
  switch (key) {
    case "rank":
      return index;
    case "liquidity":
      return row.liquidityUsd;
    case "volume":
      return row.volumeUsd.h24;
    case "h1":
      return row.priceChange.h1;
    case "h24":
      return row.priceChange.h24;
    case "turnover":
      return row.liquidityUsd && row.volumeUsd.h24 !== null ? row.volumeUsd.h24 / row.liquidityUsd : null;
    case "flags":
      return row.flags.length;
  }
}

export function PoolsTable({ rows, fetchedAt }: { rows: PoolRow[]; fetchedAt: string }) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "rank", dir: 1 });
  const [open, setOpen] = useState<string | null>(null);
  const now = useMemo(() => new Date(fetchedAt), [fetchedAt]);

  const sorted = useMemo(() => {
    const withIndex = rows.map((r, i) => ({ r, i }));
    withIndex.sort((a, b) => {
      const va = sortValue(a.r, sort.key, a.i);
      const vb = sortValue(b.r, sort.key, b.i);
      if (va === null && vb === null) return 0;
      if (va === null) return 1; // missing values always last
      if (vb === null) return -1;
      return (va - vb) * sort.dir;
    });
    return withIndex;
  }, [rows, sort]);

  if (rows.length === 0) {
    return <p className="p-6 text-center text-sm text-zinc-400">CoinGecko returned no pools for this view.</p>;
  }

  const toggle = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: (s.dir * -1) as 1 | -1 } : { key, dir: key === "rank" ? 1 : -1 }));

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="border-b border-zinc-800 text-left text-xs uppercase tracking-wide text-zinc-500">
            <th className="px-3 py-2 font-medium">Pool</th>
            {COLUMNS.map((c) => (
              <th key={c.key} className={`px-3 py-2 text-right font-medium ${c.className ?? ""}`}>
                <button type="button" onClick={() => toggle(c.key)} className="hover:text-zinc-200">
                  {c.label}
                  {sort.key === c.key ? (sort.dir === 1 ? " ↑" : " ↓") : ""}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map(({ r, i }) => (
            <PoolRowView
              key={r.id}
              row={r}
              rank={i + 1}
              now={now}
              expanded={open === r.id}
              onToggle={() => setOpen(open === r.id ? null : r.id)}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PoolRowView({
  row,
  rank,
  now,
  expanded,
  onToggle,
}: {
  row: PoolRow;
  rank: number;
  now: Date;
  expanded: boolean;
  onToggle: () => void;
}) {
  const symbol = row.baseToken?.symbol ?? row.name;
  return (
    <>
      <tr
        className="cursor-pointer border-b border-zinc-800/60 hover:bg-zinc-800/30"
        onClick={onToggle}
        aria-expanded={expanded}
      >
        <td className="px-3 py-2.5">
          <div className="flex items-center gap-2">
            {row.baseToken?.imageUrl && row.baseToken.imageUrl.startsWith("https://") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={row.baseToken.imageUrl} alt="" className="h-6 w-6 rounded-full bg-zinc-800" loading="lazy" />
            ) : (
              <div className="h-6 w-6 rounded-full bg-zinc-800" />
            )}
            <div className="min-w-0">
              <div className="truncate font-medium text-zinc-100">{row.name}</div>
              <div className="text-xs text-zinc-500">
                {row.dex ?? "—"} · {fmtUsd(row.priceUsd)} · age {fmtAge(row.createdAt, now)}
              </div>
            </div>
          </div>
        </td>
        <td className="px-3 py-2.5 text-right text-zinc-500">{rank}</td>
        <td className="px-3 py-2.5 text-right tabular-nums">{fmtUsd(row.liquidityUsd, { compact: true })}</td>
        <td className="px-3 py-2.5 text-right tabular-nums">{fmtUsd(row.volumeUsd.h24, { compact: true })}</td>
        <td className={`hidden px-3 py-2.5 text-right tabular-nums sm:table-cell ${pctClass(row.priceChange.h1)}`}>
          {fmtPct(row.priceChange.h1)}
        </td>
        <td className={`px-3 py-2.5 text-right tabular-nums ${pctClass(row.priceChange.h24)}`}>
          {fmtPct(row.priceChange.h24)}
        </td>
        <td className="hidden px-3 py-2.5 text-right tabular-nums md:table-cell">
          {fmtRatio(row.volumeUsd.h24, row.liquidityUsd)}
        </td>
        <td className="px-3 py-2.5 text-right">
          {row.flags.length > 0 ? (
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-300">
              {row.flags.length}
            </span>
          ) : (
            <span className="text-zinc-600">0</span>
          )}
        </td>
      </tr>
      {expanded && (
        <tr className="border-b border-zinc-800/60 bg-zinc-900/80">
          <td colSpan={8} className="px-4 py-3 text-xs text-zinc-300">
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat label="Txns 1h (buys / sells)" value={`${row.txns.h1.buys ?? "—"} / ${row.txns.h1.sells ?? "—"}`} />
              <Stat label="Txns 24h (buys / sells)" value={`${row.txns.h24.buys ?? "—"} / ${row.txns.h24.sells ?? "—"}`} />
              <Stat label="Volume 1h" value={fmtUsd(row.volumeUsd.h1, { compact: true })} />
              <Stat label="FDV" value={fmtUsd(row.fdvUsd, { compact: true })} />
              <Stat label="Market cap" value={fmtUsd(row.marketCapUsd, { compact: true })} />
              <Stat label="Price change 6h" value={fmtPct(row.priceChange.h6)} />
            </div>
            {row.flags.length > 0 && (
              <ul className="mt-3 space-y-1">
                {row.flags.map((f) => (
                  <li key={f.id}>
                    <span className="font-medium text-amber-300">{f.label}:</span> {f.detail}
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-3 flex flex-wrap gap-3 text-violet-300">
              <a
                href={`https://www.geckoterminal.com/solana/pools/${row.address}`}
                target="_blank"
                rel="noreferrer"
                className="hover:underline"
                onClick={(e) => e.stopPropagation()}
              >
                View on GeckoTerminal ↗
              </a>
              {row.baseToken && (
                <a
                  href={`https://solscan.io/token/${row.baseToken.address}`}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:underline"
                  onClick={(e) => e.stopPropagation()}
                >
                  {symbol} on Solscan ↗
                </a>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-zinc-500">{label}</div>
      <div className="tabular-nums text-zinc-100">{value}</div>
    </div>
  );
}
