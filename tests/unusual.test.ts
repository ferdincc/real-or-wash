// Unit tests for normalization and the unusual-activity rules.
// The fixture values below are synthetic test inputs, not market data,
// and are never shown in the app.
import { describe, expect, it } from "vitest";
import { normalizePoolList, type Pool } from "@/lib/coingecko/normalize";
import { detectUnusualActivity } from "@/lib/analysis/unusual";
import type { RawPoolList } from "@/lib/coingecko/types";

const NOW = new Date("2026-12-08T12:00:00Z");

const fixture: RawPoolList = {
  data: [
    {
      id: "solana_POOL1",
      type: "pool",
      attributes: {
        name: "TEST / SOL",
        address: "POOL1",
        base_token_price_usd: "0.5",
        reserve_in_usd: "20000",
        pool_created_at: "2026-12-08T06:00:00Z",
        price_change_percentage: { h1: "-30.5", h24: "12" },
        volume_usd: { h1: "60000", h24: "240000" },
        transactions: { h1: { buys: 20, sells: 80 } },
      },
      relationships: {
        base_token: { data: { id: "solana_TOKENA", type: "token" } },
        quote_token: { data: { id: "solana_So11111111111111111111111111111111111111112", type: "token" } },
        dex: { data: { id: "raydium", type: "dex" } },
      },
    },
  ],
  included: [
    { id: "solana_TOKENA", type: "token", attributes: { address: "TOKENA", name: "Test Token", symbol: "TEST" } },
    { id: "raydium", type: "dex", attributes: { name: "Raydium" } },
  ],
};

describe("normalizePoolList", () => {
  it("parses strings into numbers and resolves included tokens", () => {
    const [p] = normalizePoolList(fixture);
    expect(p.liquidityUsd).toBe(20000);
    expect(p.priceChange.h1).toBe(-30.5);
    expect(p.priceChange.m5).toBeNull();
    expect(p.baseToken?.symbol).toBe("TEST");
    expect(p.quoteToken?.address).toBe("So11111111111111111111111111111111111111112");
    expect(p.dex).toBe("Raydium");
  });

  it("returns an empty list for malformed input", () => {
    expect(normalizePoolList({} as RawPoolList)).toEqual([]);
  });
});

describe("detectUnusualActivity", () => {
  const pool = normalizePoolList(fixture)[0];

  it("fires the expected rules with numbers from the data", () => {
    const ids = detectUnusualActivity(pool, NOW).map((f) => f.id).sort();
    expect(ids).toEqual(
      ["BUY_SELL_IMBALANCE", "HIGH_TURNOVER", "LARGE_PRICE_MOVE_1H", "NEW_POOL_HIGH_VOLUME", "VOLUME_SURGE_1H"].sort(),
    );
    const imbalance = detectUnusualActivity(pool, NOW).find((f) => f.id === "BUY_SELL_IMBALANCE");
    expect(imbalance?.label).toBe("Sell-heavy (1h)");
    expect(imbalance?.detail).toContain("80%");
  });

  it("does not fire when data is missing", () => {
    const empty: Pool = {
      ...pool,
      liquidityUsd: null,
      createdAt: null,
      priceChange: { m5: null, h1: null, h6: null, h24: null },
      volumeUsd: { m5: null, h1: null, h6: null, h24: null },
      txns: { h1: { buys: null, sells: null }, h24: { buys: null, sells: null } },
    };
    expect(detectUnusualActivity(empty, NOW)).toEqual([]);
  });

  it("flags thin liquidity", () => {
    const thin: Pool = { ...pool, liquidityUsd: 5000 };
    expect(detectUnusualActivity(thin, NOW).some((f) => f.id === "THIN_LIQUIDITY")).toBe(true);
  });
});
