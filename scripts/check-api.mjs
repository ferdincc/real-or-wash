// Verifies your CoinGecko key and the first API calls from the command line.
// Usage: npm run check:api   (reads .env.local; never prints the key)

const key = process.env.COINGECKO_API_KEY;
const base = (process.env.COINGECKO_API_BASE_URL || "https://pro-api.coingecko.com/api/v3").replace(/\/$/, "");
const WSOL = "So11111111111111111111111111111111111111112";

if (!key) {
  console.error("✗ COINGECKO_API_KEY is missing. Copy .env.example to .env.local and add your key.");
  process.exit(1);
}

async function call(label, path) {
  const started = Date.now();
  const res = await fetch(base + path, { headers: { accept: "application/json", "x-cg-pro-api-key": key } });
  const ms = Date.now() - started;
  if (!res.ok) {
    console.error(`✗ ${label}: HTTP ${res.status} (${ms} ms)`);
    return null;
  }
  console.log(`✓ ${label}: HTTP ${res.status} (${ms} ms)`);
  return res.json();
}

const price = await call(
  "Token price (wSOL)",
  `/onchain/simple/networks/solana/token_price/${WSOL}?include_24hr_price_change=true`,
);
if (price) {
  const attrs = price?.data?.attributes ?? {};
  const k = Object.keys(attrs.token_prices ?? {})[0];
  console.log(`  wSOL price (USD): ${attrs.token_prices?.[k] ?? "n/a"}, 24h change %: ${attrs.h24_price_change_percentage?.[k] ?? "n/a"}`);
}

const trending = await call("Trending Solana pools", "/onchain/networks/solana/trending_pools?include=base_token,quote_token,dex&page=1");
if (trending) {
  const pools = trending.data ?? [];
  console.log(`  ${pools.length} pools returned. First 3:`);
  for (const p of pools.slice(0, 3)) {
    console.log(`  - ${p.attributes?.name}  liquidity $${p.attributes?.reserve_in_usd}  vol24h $${p.attributes?.volume_usd?.h24}`);
  }
}

process.exit(price && trending ? 0 : 1);
