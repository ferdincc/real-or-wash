// Display helpers. Missing values are shown as "—", never guessed.

export function fmtUsd(n: number | null, opts: { compact?: boolean } = {}): string {
  if (n === null) return "—";
  if (opts.compact) {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      notation: "compact",
      // Set both bounds explicitly: Node and browsers disagree on the default
      // minimum for compact currency ("$3M" vs "$3.00M"), which breaks hydration.
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(n);
  }
  // Small token prices need significant digits, not 2 decimals.
  if (Math.abs(n) > 0 && Math.abs(n) < 1) {
    return "$" + n.toPrecision(4).replace(/\.?0+$/, "");
  }
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(n);
}

export function fmtPct(n: number | null): string {
  if (n === null) return "—";
  return `${n > 0 ? "+" : ""}${n.toFixed(2)}%`;
}

export function pctClass(n: number | null): string {
  if (n === null || n === 0) return "text-zinc-400";
  return n > 0 ? "text-emerald-400" : "text-rose-400";
}

export function fmtRatio(num: number | null, den: number | null): string {
  if (num === null || den === null || den <= 0) return "—";
  return `${(num / den).toFixed(2)}×`;
}

export function fmtAge(iso: string | null, now: Date): string {
  if (!iso) return "—";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "—";
  const h = (now.getTime() - t) / 3_600_000;
  if (h < 1) return `${Math.max(1, Math.round(h * 60))}m`;
  if (h < 48) return `${Math.round(h)}h`;
  return `${Math.round(h / 24)}d`;
}

export function fmtTime(iso: string): string {
  return `${new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "UTC" })} UTC`;
}
