// Unit tests for the new-pool scout. Fixture values are synthetic test inputs,
// not market data, and are never shown in the app.
import { describe, expect, it } from "vitest";
import { normalizeTokenInfo, type Pool, type TokenSafety } from "@/lib/coingecko/normalize";
import { scoutPool, sortResults, verdictOf, type Check } from "@/lib/scout/rules";
import { buildBrief, summarize } from "@/lib/scout/brief";
import { SCOUT_RULES } from "@/lib/scout/rules";

const NOW = new Date("2026-12-09T12:00:00Z");

const pool = (over: Partial<Pool> = {}): Pool => ({
  id: "solana_P",
  address: "P",
  name: "TEST / SOL",
  dex: "PumpSwap",
  baseToken: { address: "T", name: "Test", symbol: "TEST", imageUrl: null },
  quoteToken: { address: "So11111111111111111111111111111111111111112", name: "SOL", symbol: "SOL", imageUrl: null },
  priceUsd: 0.001,
  fdvUsd: 100_000,
  marketCapUsd: null,
  liquidityUsd: 50_000,
  createdAt: "2026-12-09T06:00:00Z",
  priceChange: { m5: 0, h1: 5, h6: 10, h24: null },
  volumeUsd: { m5: 100, h1: 5_000, h6: 20_000, h24: 40_000 },
  txns: { h1: { buys: 40, sells: 20 }, h24: { buys: 400, sells: 200 } },
  traders24h: { buyers: 300, sellers: 150, unique: 380 },
  ...over,
});

const clean: TokenSafety = {
  address: "T",
  name: "Test",
  symbol: "TEST",
  mintAuthority: false,
  freezeAuthority: false,
  honeypot: null,
  gtScore: 70,
  gtVerified: false,
  holderCount: 1200,
  top10HoldersPct: 30,
  devHoldingPct: 0,
  hasSocials: true,
  launchpadGraduationPct: null,
  launchpadCompleted: null,
};

describe("normalizeTokenInfo", () => {
  it("maps yes/no authorities and holder distribution", () => {
    const t = normalizeTokenInfo(
      {
        data: {
          attributes: {
            address: "T",
            mint_authority: "yes",
            freeze_authority: "no",
            is_honeypot: "unknown",
            gt_score: 21.8,
            holders: { count: 50, distribution_percentage: { top_10: "62.5" } },
            developer_holding_percentage: "0.95",
            websites: [],
            twitter_handle: null,
          },
        },
      },
      "T",
    );
    expect(t.mintAuthority).toBe(true);
    expect(t.freezeAuthority).toBe(false);
    expect(t.honeypot).toBeNull();
    expect(t.top10HoldersPct).toBe(62.5);
    expect(t.devHoldingPct).toBe(0.95);
    expect(t.hasSocials).toBe(false);
  });

  it("returns nulls, not guesses, when fields are missing", () => {
    const t = normalizeTokenInfo({}, "T");
    expect(t.mintAuthority).toBeNull();
    expect(t.gtScore).toBeNull();
    expect(t.top10HoldersPct).toBeNull();
  });
});

describe("scout verdicts", () => {
  it("passes a pool when every check runs clean", () => {
    const r = scoutPool(pool(), clean, NOW);
    expect(r.verdict).toBe("PASS");
    expect(r.reasons).toEqual([]);
    expect(r.ageHours).toBe(6);
  });

  it("drops a pool with a live mint authority", () => {
    const r = scoutPool(pool(), { ...clean, mintAuthority: true }, NOW);
    expect(r.verdict).toBe("DROP");
    expect(r.reasons).toContain("Mint authority live");
  });

  it("drops thin liquidity and concentrated supply", () => {
    const r = scoutPool(pool({ liquidityUsd: 4_000 }), { ...clean, top10HoldersPct: 80 }, NOW);
    expect(r.verdict).toBe("DROP");
    expect(r.reasons).toEqual(expect.arrayContaining(["Thin liquidity", "Concentrated holders"]));
  });

  it("never passes when data is missing: unknown means WATCH", () => {
    const r = scoutPool(pool(), { ...clean, top10HoldersPct: null }, NOW);
    expect(r.verdict).toBe("WATCH");
    expect(r.reasons).toContain("Holder concentration: unknown");
  });

  it("treats a missing token info response as WATCH, not PASS", () => {
    expect(scoutPool(pool(), null, NOW).verdict).toBe("WATCH");
  });

  it("warns on sell pressure and sharp 1h drops", () => {
    const r = scoutPool(pool({ priceChange: { m5: 0, h1: -45, h6: 0, h24: null }, txns: { h1: { buys: 5, sells: 45 }, h24: { buys: 0, sells: 0 } } }), clean, NOW);
    expect(r.verdict).toBe("WATCH");
    expect(r.checks.map((c) => c.id)).toEqual(expect.arrayContaining(["PRICE_DUMP_1H", "SELL_PRESSURE_1H"]));
  });

  it("drops pools with very few holders (wash-trading signature)", () => {
    const r = scoutPool(pool(), { ...clean, holderCount: 12, top10HoldersPct: 4 }, NOW);
    expect(r.verdict).toBe("DROP");
    expect(r.checks.find((c) => c.id === "FEW_HOLDERS")?.detail).toBe("Only 12 holders for $40.0K of 24h volume (minimum 50).");
  });

  it("only uses honeypot when CoinGecko says true", () => {
    expect(scoutPool(pool(), { ...clean, honeypot: null }, NOW).checks.some((c) => c.id === "HONEYPOT")).toBe(false);
    expect(scoutPool(pool(), { ...clean, honeypot: true }, NOW).verdict).toBe("DROP");
  });

  it("a hard fail outranks warnings", () => {
    const checks: Check[] = [
      { id: "GT_SCORE", label: "Low GT Score", severity: "soft", status: "warn", detail: "" },
      { id: "LIQUIDITY", label: "Thin liquidity", severity: "hard", status: "fail", detail: "" },
    ];
    expect(verdictOf(checks)).toEqual({ verdict: "DROP", reasons: ["Thin liquidity"] });
  });

  it("sorts PASS, WATCH, DROP and by volume within a group", () => {
    const a = scoutPool(pool({ id: "a", volumeUsd: { m5: 0, h1: 0, h6: 0, h24: 10 } }), clean, NOW);
    const b = scoutPool(pool({ id: "b", volumeUsd: { m5: 0, h1: 0, h6: 0, h24: 99 } }), clean, NOW);
    const c = scoutPool(pool({ id: "c" }), { ...clean, mintAuthority: true }, NOW);
    const d = scoutPool(pool({ id: "d" }), null, NOW);
    expect(sortResults([c, a, d, b]).map((r) => r.pool.id)).toEqual(["b", "a", "d", "c"]);
  });
});

describe("buildBrief", () => {
  it("summarizes counts, drop reasons and passed pools from the data only", () => {
    const results = [
      scoutPool(pool({ id: "ok", name: "GOOD / SOL" }), clean, NOW),
      scoutPool(pool({ id: "x" }), { ...clean, mintAuthority: true }, NOW),
      scoutPool(pool({ id: "y", liquidityUsd: 100 }), clean, NOW),
    ];
    const text = buildBrief({ results, fetchedAt: NOW.toISOString(), maxAgeHours: 24, rules: SCOUT_RULES });
    expect(text).toContain("9 Dec 2026, 12:00 UTC");
    expect(text).toContain("Safety: PASS 1 · WATCH 0 · DROP 2");
    expect(text).toContain("Wash-trading signals in");
    expect(text).toContain("Mint authority live (1)");
    expect(text).toContain("1. GOOD / SOL (PumpSwap): liq $50.0K, vol 24h $40.0K, 6h old, GT 70, top-10 30%, reality ");
    expect(text).toContain("Not financial advice");
  });
});

describe("summarize", () => {
  it("measures one-sided volume from wallet counts", () => {
    const a = scoutPool(pool({ traders24h: { buyers: 2000, sellers: 20, unique: 2010 }, volumeUsd: { m5: null, h1: null, h6: null, h24: 300 } }), clean, NOW);
    const b = scoutPool(pool({ volumeUsd: { m5: null, h1: null, h6: null, h24: 100 } }), clean, NOW);
    const s = summarize([a, b]);
    expect(s.oneSided).toEqual({ count: 1, volume: 300, volumeShare: 0.75 });
  });
});
