import type { RawIncluded, RawPool, RawPoolList, RawTokenInfo } from "./types";

/** A pool with numbers parsed. `null` means CoinGecko did not provide the value. */
export interface Pool {
  id: string;
  address: string;
  name: string;
  dex: string | null;
  baseToken: TokenRef | null;
  quoteToken: TokenRef | null;
  priceUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  liquidityUsd: number | null;
  createdAt: string | null;
  priceChange: { m5: number | null; h1: number | null; h6: number | null; h24: number | null };
  volumeUsd: { m5: number | null; h1: number | null; h6: number | null; h24: number | null };
  txns: {
    h1: { buys: number | null; sells: number | null };
    h24: { buys: number | null; sells: number | null };
  };
  /** Distinct wallets over the last 24h. */
  traders24h: { buyers: number | null; sellers: number | null; unique: number | null };
}

export interface TokenRef {
  address: string;
  name: string | null;
  symbol: string | null;
  imageUrl: string | null;
}

export function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function toCount(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** "solana_ABC123" -> "ABC123" */
export function stripNetworkPrefix(id: string): string {
  const i = id.indexOf("_");
  return i >= 0 ? id.slice(i + 1) : id;
}

function tokenFromIncluded(ref: string | undefined, index: Map<string, RawIncluded>): TokenRef | null {
  if (!ref) return null;
  const inc = index.get(ref);
  return {
    address: inc?.attributes?.address ?? stripNetworkPrefix(ref),
    name: inc?.attributes?.name ?? null,
    symbol: inc?.attributes?.symbol ?? null,
    imageUrl: inc?.attributes?.image_url ?? null,
  };
}

export function normalizePool(raw: RawPool, index: Map<string, RawIncluded>): Pool {
  const a = raw.attributes ?? {};
  const rel = raw.relationships ?? {};
  const dexRef = rel.dex?.data?.id;
  const dexInc = dexRef ? index.get(dexRef) : undefined;

  return {
    id: raw.id,
    address: a.address ?? stripNetworkPrefix(raw.id),
    name: a.name ?? "Unknown pool",
    dex: dexInc?.attributes?.name ?? dexRef ?? null,
    baseToken: tokenFromIncluded(rel.base_token?.data?.id, index),
    quoteToken: tokenFromIncluded(rel.quote_token?.data?.id, index),
    priceUsd: toNum(a.base_token_price_usd),
    fdvUsd: toNum(a.fdv_usd),
    marketCapUsd: toNum(a.market_cap_usd),
    liquidityUsd: toNum(a.reserve_in_usd),
    createdAt: a.pool_created_at ?? null,
    priceChange: {
      m5: toNum(a.price_change_percentage?.m5),
      h1: toNum(a.price_change_percentage?.h1),
      h6: toNum(a.price_change_percentage?.h6),
      h24: toNum(a.price_change_percentage?.h24),
    },
    volumeUsd: {
      m5: toNum(a.volume_usd?.m5),
      h1: toNum(a.volume_usd?.h1),
      h6: toNum(a.volume_usd?.h6),
      h24: toNum(a.volume_usd?.h24),
    },
    txns: {
      h1: { buys: toCount(a.transactions?.h1?.buys), sells: toCount(a.transactions?.h1?.sells) },
      h24: { buys: toCount(a.transactions?.h24?.buys), sells: toCount(a.transactions?.h24?.sells) },
    },
    traders24h: {
      buyers: toCount(a.transactions?.h24?.buyers),
      sellers: toCount(a.transactions?.h24?.sellers),
      unique: toCount(a.transactions?.h24?.unique_traders),
    },
  };
}

export function normalizePoolList(raw: RawPoolList): Pool[] {
  if (!raw || !Array.isArray(raw.data)) return [];
  const index = new Map<string, RawIncluded>();
  for (const inc of raw.included ?? []) index.set(inc.id, inc);
  return raw.data.filter((p) => p && p.type === "pool").map((p) => normalizePool(p, index));
}

/** Token safety data. `null` means CoinGecko did not report the value. */
export interface TokenSafety {
  address: string;
  name: string | null;
  symbol: string | null;
  /** true = authority still set (supply can change), false = revoked. */
  mintAuthority: boolean | null;
  freezeAuthority: boolean | null;
  /** Only `true` is meaningful: CoinGecko's honeypot scan does not support Solana. */
  honeypot: boolean | null;
  gtScore: number | null;
  gtVerified: boolean;
  holderCount: number | null;
  /** Share of supply held by the top 10 holders, in percent. */
  top10HoldersPct: number | null;
  devHoldingPct: number | null;
  hasSocials: boolean;
  launchpadGraduationPct: number | null;
  launchpadCompleted: boolean | null;
}

const yesNo = (v: unknown): boolean | null => (v === "yes" ? true : v === "no" ? false : null);

export function normalizeTokenInfo(raw: RawTokenInfo, address: string): TokenSafety {
  const a = raw?.data?.attributes ?? {};
  const dist = a.holders?.distribution_percentage ?? null;
  const honeypot = a.is_honeypot === true || a.is_honeypot === "yes" ? true : a.is_honeypot === false || a.is_honeypot === "no" ? false : null;
  return {
    address: a.address ?? address,
    name: a.name ?? null,
    symbol: a.symbol ?? null,
    mintAuthority: yesNo(a.mint_authority),
    freezeAuthority: yesNo(a.freeze_authority),
    honeypot,
    gtScore: toNum(a.gt_score),
    gtVerified: a.gt_verified === true,
    holderCount: toNum(a.holders?.count),
    top10HoldersPct: dist ? toNum(dist.top_10) : null,
    devHoldingPct: toNum(a.developer_holding_percentage),
    hasSocials:
      (Array.isArray(a.websites) && a.websites.length > 0) || !!a.twitter_handle || !!a.telegram_handle || !!a.discord_url,
    launchpadGraduationPct: toNum(a.launchpad_details?.graduation_percentage),
    launchpadCompleted: a.launchpad_details?.completed ?? null,
  };
}
