// Unit tests for the reality score. Fixture values are synthetic test inputs
// shaped like the two patterns seen in real runs, not market data.
import { describe, expect, it } from "vitest";
import type { Pool, TokenSafety } from "@/lib/coingecko/normalize";
import { cloneGroups, isOneSided, realityOf } from "@/lib/scout/reality";

const base: Pool = {
  id: "solana_P",
  address: "P",
  name: "TEST / SOL",
  dex: "PumpSwap",
  baseToken: { address: "T", name: "Test", symbol: "TEST", imageUrl: null },
  quoteToken: null,
  priceUsd: 0.001,
  fdvUsd: null,
  marketCapUsd: null,
  liquidityUsd: 100_000,
  createdAt: "2026-12-09T06:00:00Z",
  priceChange: { m5: null, h1: null, h6: null, h24: null },
  volumeUsd: { m5: null, h1: null, h6: null, h24: 2_000_000 },
  txns: { h1: { buys: null, sells: null }, h24: { buys: 30_000, sells: 20_000 } },
  traders24h: { buyers: 7_000, sellers: 6_000, unique: 8_000 },
};

const token: TokenSafety = {
  address: "T",
  name: "Test",
  symbol: "TEST",
  mintAuthority: false,
  freezeAuthority: false,
  honeypot: null,
  gtScore: 70,
  gtVerified: false,
  holderCount: 2_500,
  top10HoldersPct: 25,
  devHoldingPct: 0,
  hasSocials: true,
  launchpadGraduationPct: null,
  launchpadCompleted: null,
};

describe("realityOf", () => {
  it("scores an organic pattern high: many sellers, small trades, holders stay", () => {
    const r = realityOf(base, token);
    expect(r.score).toBe(100);
    expect(r.tier).toBe("ORGANIC");
    expect(r.coverage).toBe(1);
    expect(r.avgTradeUsd).toBe(40);
  });

  it("scores the wash pattern low: 2,000 buyers, 20 sellers, 25 holders, dev holds most", () => {
    const wash: Pool = {
      ...base,
      volumeUsd: { ...base.volumeUsd, h24: 15_000_000 },
      txns: { ...base.txns, h24: { buys: 39_000, sells: 700 } },
      traders24h: { buyers: 1_950, sellers: 20, unique: 1_960 },
    };
    const r = realityOf(wash, { ...token, holderCount: 25, top10HoldersPct: 97, devHoldingPct: 92 });
    expect(r.tier).toBe("WASH");
    expect(r.score).toBeLessThan(15);
    expect(r.signals.find((s) => s.id === "sellerBalance")?.score).toBe(0);
  });

  it("caps the score when the average trade is whale-sized", () => {
    const whale: Pool = {
      ...base,
      volumeUsd: { ...base.volumeUsd, h24: 4_900_000 },
      txns: { ...base.txns, h24: { buys: 30, sells: 30 } },
      traders24h: { buyers: 4, sellers: 6, unique: 7 },
    };
    const r = realityOf(whale, { ...token, holderCount: 3, top10HoldersPct: 100, devHoldingPct: null });
    expect(r.score).toBe(15);
    expect(r.notes[0]).toContain("Capped at 15");
  });

  it("caps one-sided buying even when holders and supply look fine", () => {
    const p: Pool = { ...base, traders24h: { buyers: 2_000, sellers: 27, unique: 2_010 } };
    const r = realityOf(p, { ...token, holderCount: 2_006 });
    expect(r.oneSided).toBe(true);
    expect(r.score).toBe(25);
    expect(r.tier).toBe("WASH");
    expect(r.notes[0]).toContain("2,000 wallets bought and 27 sold");
  });

  it("only flags one-sided buying with enough buyers, under 3 sellers per 100, and known counts", () => {
    const f = (buyers: number | null, sellers: number | null) => isOneSided({ ...base, traders24h: { buyers, sellers, unique: null } });
    expect(f(500, 14)).toBe(true);
    expect(f(500, 15)).toBe(false);
    expect(f(499, 1)).toBe(false);
    expect(f(2_000, null)).toBe(false);
    expect(f(null, 3)).toBe(false);
    expect(realityOf(base, token).oneSided).toBe(false);
  });

  it("skips unreported signals and says Not enough data when coverage is low", () => {
    const r = realityOf({ ...base, traders24h: { buyers: null, sellers: null, unique: null } }, null);
    expect(r.signals.filter((s) => s.score === null).map((s) => s.id)).toEqual([
      "sellerBalance",
      "holderRetention",
      "concentration",
      "devHolding",
    ]);
    expect(r.coverage).toBeCloseTo(0.2);
    expect(r.tier).toBe("UNKNOWN");
    expect(r.score).toBe(100); // only trade size known, and it is organic, but coverage is too low to call it
  });

  it("needs 70% coverage to call a pool organic, but can flag wash at 50%", () => {
    const noHolders = realityOf(base, null); // seller balance + trade size known: 50%
    expect(noHolders.score).toBe(100);
    expect(noHolders.tier).toBe("UNKNOWN");
    const washNoHolders = realityOf({ ...base, traders24h: { buyers: 2_000, sellers: 20, unique: 2_010 }, volumeUsd: { ...base.volumeUsd, h24: 15_000_000 } }, null);
    expect(washNoHolders.tier).toBe("WASH");
  });

  it("returns a null score when nothing is known", () => {
    const r = realityOf(
      { ...base, volumeUsd: { ...base.volumeUsd, h24: null }, traders24h: { buyers: null, sellers: null, unique: null } },
      null,
    );
    expect(r.score).toBeNull();
    expect(r.tier).toBe("UNKNOWN");
  });
});

describe("cloneGroups", () => {
  it("counts distinct token addresses per symbol, case-insensitive", () => {
    const g = cloneGroups([
      { symbol: "STRN", address: "a" },
      { symbol: "strn", address: "b" },
      { symbol: "STRN", address: "b" },
      { symbol: "TOWN", address: "c" },
      { symbol: null, address: "d" },
    ]);
    expect(g.get("STRN")).toBe(2);
    expect(g.has("TOWN")).toBe(false);
  });
});
