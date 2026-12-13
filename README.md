# Solana Intelligence AI

Solana onchain market intelligence built for the **CoinGecko × Superteam "Long Tail" Hackathon**.

**Live app:** https://real-or-wash.vercel.app

**Real or Wash?** New Solana pools often show millions in volume with almost nobody holding the token. This app takes the most active pools launched in the last 6, 24 or 72 hours and, for each one:

- gives a **reality score (0–100)** for how organic its trading looks, built from five signals in CoinGecko data: selling vs buying wallets, average trade size, holders vs traders, supply spread and developer holding;
- runs **safety checks** on the token (liquidity, mint and freeze authority, holder count and concentration, developer holding) and gives a PASS / WATCH / DROP verdict;
- shows the evidence behind every number, with a 24h price and volume chart per pool.

The headline is the share of 24h volume in pools with **one-sided buying**: 500+ wallets bought and fewer than 3 sold per 100 buyers. It uses raw wallet counts, not the score. It also writes a short daily brief, ready to paste into Telegram, Discord or X.

![Real or Wash overview](docs/screenshots/real-or-wash-overview.jpg)

Who it is for: Solana traders and community callers who look at new pools every day and want the obvious traps filtered out, with the evidence, before they spend time on a token.

A second page, **Market overview** (`/market`), shows trending and new pools with rule-based unusual-activity flags.

> Informational only. Not financial advice. The app makes no price predictions and no buy/sell recommendations, and it never shows invented data: if the API fails, you see the error.

## Status

| Feature | Status |
| --- | --- |
| Server-side CoinGecko client (key stays on the server, 60s cache, timeouts, typed errors) | ✅ Done |
| First API call: onchain wSOL price (`/api/health`) | ✅ Done |
| Trending pools (5m / 1h / 6h / 24h) and new pools | ✅ Done |
| Liquidity, volume, price change, volume/liquidity analysis | ✅ Done |
| Rule-based unusual-activity detection (unit tested) | ✅ Done |
| Dark, responsive dashboard with loading skeletons, error states and auto-refresh | ✅ Done |
| New-pool scout: megafilter candidates, token safety checks, PASS / WATCH / DROP verdicts with reasons (unit tested) | ✅ Done |
| Daily brief text built from the scout run (page + `/api/scout?format=brief`) | ✅ Done |
| Reality score (5 signals, coverage-aware, unit tested) and copycat-name detection | ✅ Done |
| Charts: volume vs holders scatter, tier split, drop reasons; pool page with 24h price and volume | ✅ Done |
| AI market summary grounded in API data | ⏳ Next |
| Solana wallet connection (analyze tokens you hold) | ⏳ Next |

## Quick start

Requirements: Node.js 20.9 or newer.

```bash
npm install
cp .env.example .env.local      # then add your key to .env.local
npm run check:api               # verifies the key with two real API calls
npm run dev                     # http://localhost:3000/scout
```

Get a key: register for the hackathon on [Superteam Earn](https://superteam.fun/earn/hackathon/long-tail). Registered builders get the CoinGecko Analyst plan free until Dec 31 ([builder kit](https://faint-thicket-5vqq.here.now/start/index.html)).

## Environment variables

| Name | Required | Description |
| --- | --- | --- |
| `COINGECKO_API_KEY` | yes | CoinGecko Pro/Analyst key. Sent as the `x-cg-pro-api-key` header, server-side only. |
| `COINGECKO_API_BASE_URL` | no | Defaults to `https://pro-api.coingecko.com/api/v3`. |

### API key safety

- The key is read only in `src/lib/coingecko/client.ts`, which imports `server-only`. The build fails if any client component imports it.
- No `NEXT_PUBLIC_` prefix, so Next.js never inlines it into browser bundles.
- `.env*` is git-ignored (`.env.example` is the only exception). Never commit `.env.local`.
- API responses from `/api/*` never contain the key.

## How Coingecko API is used

Coingecko data is the product: every pool, number, score, check and verdict comes from it.

1. **Candidates:** `/onchain/pools/megafilter` (Analyst plan) returns Solana pools created in the selected window with 20+ trades and at least the minimum liquidity, sorted by 24h volume.
2. **Safety data:** `/onchain/networks/solana/tokens/{address}/info` for each launched token: mint and freeze authority, holder count, top-10 holder share, developer holding, GT Score, socials.
3. **Rules:** `src/lib/scout/rules.ts` turns those values into checks and a verdict. A value Coingecko does not report is shown as unknown and the pool can only be WATCH, never PASS.
4. **Reality score:** `src/lib/scout/reality.ts` uses the megafilter's 24h `buyers`, `sellers` and `unique_traders`, trade count and volume, plus the token's holder count, top-10 share and developer holding.
5. **Pool page:** `/onchain/networks/solana/pools/{address}` and `/pools/{address}/ohlcv/minute?aggregate=15` for the 24h price and volume chart.
6. **Brief:** `src/lib/scout/brief.ts` writes the daily text from the same results, with no extra data.

Responses are cached on the server (pools 60s, token info 10 min), so one page view costs at most ~2 megafilter calls plus one call per new token.

## How Solana is used

- Everything is Solana onchain data: pools on Solana DEXes (PumpSwap, Raydium, Meteora, Orca…), SPL token mint and freeze authorities, holder distribution and developer wallets.
- Mint and freeze authority are Solana token-program concepts: a live mint authority can create new supply, a live freeze authority can freeze holder accounts.
- Each result links to the pool on GeckoTerminal and the token on Solscan.

## CoinGecko endpoints used

| Endpoint | Used for |
| --- | --- |
| `GET /onchain/simple/networks/solana/token_price/{address}?include_24hr_price_change=true` | SOL price card and `/api/health` (the builder kit's first call) |
| `GET /onchain/networks/solana/trending_pools?include=base_token,quote_token,dex&duration=…` | Trending pools table |
| `GET /onchain/networks/solana/new_pools?include=base_token,quote_token,dex` | New pools table |
| `GET /onchain/pools/megafilter?networks=solana&pool_created_hour_max=…&reserve_in_usd_min=…&tx_count_min=20&sort=h24_volume_usd_desc` | Scout candidates |
| `GET /onchain/networks/solana/tokens/{address}/info` | Scout safety checks, reality score |
| `GET /onchain/networks/solana/pools/{address}?include=base_token,quote_token,dex` | Pool page |
| `GET /onchain/networks/solana/pools/{address}/ohlcv/minute?aggregate=15&limit=96` | Pool page price and volume chart |

Internal routes:

- `GET /api/health`: first working CoinGecko request (wSOL price).
- `GET /api/pools/trending?duration=1h`: normalized trending pools, each with its flags.
- `GET /api/scout?age=24&minLiq=10000`: scout results with every check and verdict.
- `GET /api/scout?age=24&minLiq=10000&format=brief`: the daily brief as plain text.
- Page `/scout/{poolAddress}`: one pool with its reality score breakdown, safety checks and 24h chart.

## Reality score

Defined in `src/lib/scout/reality.ts` (`REALITY`). Each signal scores 0–1 and only counts when CoinGecko reported its inputs; the score is the weighted average of the known signals.

| Signal | Weight | 1.0 (organic) | 0.0 (one-sided) |
| --- | --- | --- | --- |
| Seller balance: selling / buying wallets, 24h | 30 | ≥ 0.25 | ≤ 0.03 |
| Average trade: 24h volume / trades | 20 | ≤ $150 | ≥ $1,000 |
| Holder retention: holders / unique traders | 20 | ≥ 0.20 | ≤ 0.02 |
| Supply spread: top 10 holders' share | 20 | ≤ 40% | ≥ 90% |
| Developer holding | 10 | ≤ 5% | ≥ 50% |

- ≥ 70 looks organic, 40–69 mixed signals, below 40 wash-trading signals.
- An average trade of $10K or more caps the score at 15.
- **One-sided buying** (500+ buying wallets, under 3 selling wallets per 100 buyers in 24h) caps the score at 25, even when holders or supply spread look fine.
- Below 50% coverage the tier is "Not enough data"; calling a pool organic needs 70%.
- Thresholds come from real runs: in wash-traded pools about 2,000 wallets bought, about 20 sold and almost none held; in organic pools sellers numbered in the thousands and trades averaged $40–110.
- Why the one-sided rule exists: on 12 Dec 2026, 17 of the 40 pools in a run had 1,539–2,028 buyers and 12–32 sellers, and the score alone called 8 of them "mixed". The old headline, based on the score, moved from 27% to 72% when its cutoff moved from 38 to 44. In the same run the one-sided share stays at 73–76% for any limit from 2.5 to 5 sellers per 100 buyers.
- It is a pattern, not proof of who is behind the trades.
- Copycat names (one symbol launched by several token addresses in the same run) are shown, but do not change the score: the data cannot tell which one is the original.

## Scout rules

Defined in `src/lib/scout/rules.ts` (`SCOUT_RULES`). Hard checks drop a pool; soft checks and missing data make it WATCH; only a fully checked, clean pool is PASS.

| Check | Type | Fails when |
| --- | --- | --- |
| Liquidity | hard | below the chosen minimum ($5K / $10K / $50K, default $10K) |
| Mint authority | hard | still set |
| Freeze authority | hard | still set |
| Holder count | hard | fewer than 50 holders (wash-trading signature) |
| Holder concentration | hard | top 10 holders own over 50% of supply |
| Developer holding | hard | developer wallet holds over 10% |
| Honeypot | hard | Coingecko reports `true` (its scan does not cover Solana, so unknown is ignored) |
| GT Score | soft | below 50 |
| Socials | soft | no website or social account |
| Sharp 1h drop | soft | price down 30% or more in 1h |
| Sell pressure | soft | 75%+ of 30+ trades in the last hour are sells |

## Unusual-activity rules

Defined in `src/lib/analysis/unusual.ts` (`THRESHOLDS`). A rule only fires when every number it needs came from the API. Flags describe the data; they are not labelled as risks or opportunities.

| Flag | Fires when |
| --- | --- |
| High turnover | 24h volume ≥ 5× liquidity |
| Thin liquidity | Liquidity < $10K |
| Buy-heavy / Sell-heavy (1h) | ≥ 50 txns in the last hour and ≥ 75% on one side |
| Large 1h price move | \|1h price change\| ≥ 25% |
| Volume surge (1h) | 1h volume ≥ $10K and ≥ 3× the 24h hourly average |
| New pool, high volume | Pool younger than 24h with ≥ $100K 24h volume |

## Architecture

```
src/
  app/
    scout/page.tsx           Real or Wash? overview (headline, charts, pool list, brief)
    scout/[pool]/page.tsx    One pool: reality breakdown, safety checks, 24h chart
    market/page.tsx          Market overview (server components, each section in <Suspense>)
    error.tsx                Error boundary for unexpected failures
    api/health/route.ts      First API call
    api/pools/trending/      JSON endpoint for trending pools and flags
    api/scout/               JSON or plain-text brief for the scout
  lib/
    coingecko/client.ts      Server-only fetch: auth header, 10s timeout, 60s TTL cache,
                             in-flight de-duplication, typed errors (401/404/429/5xx/timeout)
    coingecko/solana.ts      Solana endpoint wrappers
    coingecko/normalize.ts   Raw JSON:API response → typed Pool (strings → numbers, missing → null)
    analysis/unusual.ts      Unusual-activity rules
    scout/rules.ts           Scout checks and verdicts (pure, unit tested)
    scout/brief.ts           Daily brief text and run summary (pure, unit tested)
    scout/reality.ts         Reality score and copycat names (pure, unit tested)
    scout/run.ts             Server-only: megafilter → token info (8 in parallel) → verdicts
    format.ts                Display formatting (missing values shown as "—")
  components/                PoolsTable, AutoRefresh, ErrorState, Skeletons, CopyBrief
  components/charts/         SVG charts: scatter, tier bar, reason bars, price/volume, meters
scripts/check-api.mjs        CLI check of the key and endpoints
tests/                       Vitest unit tests (synthetic fixtures, never shown in the UI)
```

Data flow: the browser never calls CoinGecko. Server components call `lib/coingecko`. The client `AutoRefresh` component calls `router.refresh()` every 60s, and the server cache keeps each endpoint to at most one upstream call per minute.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build / server |
| `npm test` | Unit tests (normalization and rules) |
| `npm run check:api` | Calls the real API with your `.env.local` key |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript |

## Screenshots

| Overview | Pool with wash-trading signals | Pool that looks organic |
| --- | --- | --- |
| ![](docs/screenshots/real-or-wash-overview.jpg) | ![](docs/screenshots/pool-wash-signals.jpg) | ![](docs/screenshots/pool-organic.jpg) |

## Built during the hackathon

The whole project was built from 1 Dec 2026. The New-pool scout (`src/lib/scout/`, `src/app/scout/`, `src/app/api/scout/`) was added on 9 Dec 2026, the reality score, charts and pool page on 10 Dec 2026, and the one-sided buying signal on 12 Dec 2026.

## Hackathon rules this project follows

- Built during the hackathon (from Dec 1, 2026).
- No API keys in code or Git.
- No fabricated data, price predictions or investment advice.
- Only features that actually work are described as done (see Status).
