/**
 * Raw response shapes for CoinGecko onchain (GeckoTerminal) endpoints.
 * Numeric values arrive as strings (or null) and are normalized in solana.ts.
 * Fields are optional on purpose: we never assume a field exists.
 */

type NumStr = string | null | undefined;

export interface TxBucket {
  buys?: number;
  sells?: number;
  buyers?: number;
  sellers?: number;
  unique_traders?: number;
}

export interface RawPoolAttributes {
  name?: string;
  address?: string;
  base_token_price_usd?: NumStr;
  quote_token_price_usd?: NumStr;
  fdv_usd?: NumStr;
  market_cap_usd?: NumStr;
  reserve_in_usd?: NumStr;
  pool_created_at?: string | null;
  price_change_percentage?: Partial<Record<"m5" | "m15" | "m30" | "h1" | "h6" | "h24", NumStr>>;
  transactions?: Partial<Record<"m5" | "m15" | "m30" | "h1" | "h6" | "h24", TxBucket>>;
  volume_usd?: Partial<Record<"m5" | "m15" | "m30" | "h1" | "h6" | "h24", NumStr>>;
}

export interface RelRef {
  data?: { id: string; type: string } | null;
}

export interface RawPool {
  id: string;
  type: "pool";
  attributes: RawPoolAttributes;
  relationships?: {
    base_token?: RelRef;
    quote_token?: RelRef;
    dex?: RelRef;
  };
}

export interface RawIncluded {
  id: string;
  type: "token" | "dex" | string;
  attributes?: {
    address?: string;
    name?: string;
    symbol?: string;
    image_url?: string | null;
  };
}

export interface RawPoolList {
  data: RawPool[];
  included?: RawIncluded[];
}

export interface RawSimpleTokenPrice {
  data?: {
    id?: string;
    type?: string;
    attributes?: {
      token_prices?: Record<string, NumStr>;
      h24_price_change_percentage?: Record<string, NumStr>;
    };
  };
}

/** GET /onchain/networks/{network}/tokens/{address}/info */
export interface RawTokenInfo {
  data?: {
    id?: string;
    type?: string;
    attributes?: {
      address?: string;
      name?: string | null;
      symbol?: string | null;
      image_url?: string | null;
      websites?: string[] | null;
      twitter_handle?: string | null;
      telegram_handle?: string | null;
      discord_url?: string | null;
      gt_score?: number | null;
      gt_verified?: boolean | null;
      holders?: {
        count?: number | null;
        distribution_percentage?: Record<string, NumStr> | null;
        last_updated?: string | null;
      } | null;
      /** "yes" = authority still set, "no" = revoked, null = unknown. */
      mint_authority?: string | null;
      freeze_authority?: string | null;
      /** boolean, or the string "unknown". Not supported for Solana by CoinGecko. */
      is_honeypot?: boolean | string | null;
      developer_address?: string | null;
      developer_holding_percentage?: NumStr;
      launchpad_details?: {
        graduation_percentage?: number | null;
        completed?: boolean | null;
        completed_at?: string | null;
        migrated_destination_pool_address?: string | null;
      } | null;
    };
  };
}

/** GET /onchain/networks/{network}/pools/{address} */
export interface RawPoolSingle {
  data: RawPool;
  included?: RawIncluded[];
}

/** GET /onchain/networks/{network}/pools/{address}/ohlcv/{timeframe}: [unix s, open, high, low, close, volume USD], newest first. */
export interface RawOhlcv {
  data?: { attributes?: { ohlcv_list?: [number, number, number, number, number, number][] } };
}
