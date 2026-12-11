# TradingWave AI (TWAI)

**A futuristic AI Command Centre for multi-asset trading: research, paper trading and live execution through your own broker.**

Design system: **Aurora AI** · Themes: **Dark + Light** · Stack: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, Zustand, TradingView Lightweight Charts.

```
┌──────────────────────────── TRADINGWAVE AI CORE ────────────────────────────┐
│                    Central intelligence and orchestration                    │
├──────────────────────────────────┬───────────────────────────────────────────┤
│ Market Data AI · live feeds      │ Strategy AI · strategy creation          │
│ Backtesting AI · simulation      │ Execution AI · broker connectivity       │
│ Risk AI · risk surveillance      │ Research AI · quantitative research      │
│ Portfolio AI · portfolio intel   │ System AI · uptime and recovery          │
├──────────────────────────────────┴───────────────────────────────────────────┤
│           UNIFIED TRADING ENGINE · Research · Paper Trading · Live           │
└──────────────────────────────────────────────────────────────────────────────┘
```

Every agent's status is **derived from real subsystem health** (feed messages, configured credentials, running jobs, paper-book state) in `src/lib/agents.ts`. Nothing is simulated: an agent with nothing to do says *idle*, and an unconfigured integration says *not configured*.

## Modules and routes

| Route | Module | Agent | Data source |
|---|---|---|---|
| `/` | Command Centre (AI Core, agent grid, sessions, watchlist, connectivity) | Core | All of the below |
| `/markets`, `/markets/[symbol]` | Crypto, FX, India (NSE/BSE/MCX) boards and symbol charts | Market Data AI | Binance WebSocket + REST, ECB via Frankfurter, Angel One SmartAPI or Zerodha Kite Connect |
| `/strategies` | Rule-based strategy builder with templates | Strategy AI | Local store |
| `/backtest` | Historical simulation engine with metrics | Backtesting AI | Binance klines / Kite historical |
| `/paper` | Paper trading: order ticket, blotter, account | Execution AI | Local paper engine on live prices |
| `/portfolio` | Paper book + broker holdings | Portfolio AI | Paper store, Angel One / Kite holdings |
| `/risk` | Exposure, concentration, drawdown surveillance | Risk AI | Paper book + live prices |
| `/research` | Indicator studies and quantitative research | Research AI | Binance klines |
| `/system` | Feed health, latency, reconnects, recovery | System AI | Health store |
| `/settings` | Theme, broker connection, preferences | — | `/api/status` |

Server APIs (`src/app/api`): `broker/angel/{login,logout,quote,historical,instruments,portfolio}`, `broker/kite/{login,callback,logout,quote,historical,instruments,portfolio,orders,ticker-auth}`, `explain` (optional Gemini plain-language backtest explanation), `status` (booleans only, never key material).

## Getting started

```bash
pnpm install
cp .env.example .env.local   # fill in only what you use
pnpm dev                     # http://localhost:3000
```

Crypto (Binance) and FX (ECB) work with **no keys**.

India markets (NSE, BSE, MCX) come from your own broker API, whichever is connected:

- **Angel One SmartAPI (free, includes market data):** create an app at smartapi.angelbroking.com, enable TOTP, set `ANGEL_API_KEY` and `SESSION_SECRET`, then sign in daily in Settings with client ID, MPIN and TOTP. Quotes poll every 5 s (SmartAPI allows 1 quote request/s, 50 symbols each); candles and holdings included. Instruments resolve from Angel's public instrument master, including MCX front-month futures.
- **Zerodha Kite Connect (₹500/month for data):** set its redirect URL to `<origin>/api/broker/kite/callback`. Live order placement stays **off** unless `KITE_ENABLE_LIVE_ORDERS=true`.

A connected broker takes priority; with both connected, Angel One feeds the India boards.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` / `pnpm build` / `pnpm start` | Develop, build, serve |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm lint` | ESLint (next/core-web-vitals) |
| `pnpm test` | Vitest unit tests (indicators, backtest, paper engine, sessions, Kite, agents, formatting, WCAG contrast of every token pair) |
| `pnpm test:e2e` | Playwright: every route × dark/light × mobile/tablet/laptop/desktop-XL, axe WCAG 2.2 AA scan, overflow check, screenshots |
| `pnpm check:feeds` | Pings the real public feeds and reports HTTP status and latency |

CI (`.github/workflows/ci.yml`) runs typecheck, lint, unit tests, build and the e2e suite on every push and PR, and uploads the Playwright report with screenshots of both themes. `deploy.yml` deploys `main` to Vercel (region `bom1`, Mumbai) once the repo has `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` secrets.

## Aurora AI design system

- **Brand:** Quantum Violet `#8B5CF6`, Aurora Aqua `#00E5C3`, Neon Lime `#B4FF5C`.
- **Tokens:** `src/styles/tokens.css` defines every colour as an `R G B` triplet under `[data-theme="dark"]` and `[data-theme="light"]`: surfaces, text, borders, brand, market semantics (bullish, bearish, warning, neutral), agent identities, radii, spacing, motion, layout. `tailwind.config.ts` maps them to utilities, so components never hard-code colour.
- **Typography:** Space Grotesk (display), Inter (UI), JetBrains Mono (prices, timestamps, tickers) via `next/font`.
- **Theme management:** `next-themes` on `data-theme`, persisted; charts re-theme through `useChartTheme`.
- **Primitives:** `src/components/ui` (Badge, Button, Card, Dropdown, Field, Icon, Modal, PriceCell, Skeleton, StateView, StatusDot, Table, Tabs, Toast, Tooltip).
- **States:** `StateView` and `BrokerGate` render loading, empty, disconnected, error, not-configured and permission-denied states. Timestamps carry an "as of" (`AsOf`) so stale data is never shown as live.
- **Responsive:** sidebar on laptop/desktop, collapsible on tablet, bottom navigation on mobile (`MobileNav`).
- **Accessibility:** WCAG 2.2 AA contrast enforced by unit tests on every text/surface pair; axe scans in e2e; visible focus rings; `prefers-reduced-motion` respected.

## Honesty rules (no dummy data)

- No fake prices, feeds, fills or agent activity. Every number comes from Binance, the ECB, Zerodha Kite, or the user's own paper book.
- A feed is only shown as *live* when its socket is actually delivering messages; otherwise it shows *connecting*, *stale*, or *disconnected*.
- Paper fills use the last real price; they are labelled as paper everywhere.

## Limitations

- `api.binance.com` returns HTTP 451 from some regions (including US-hosted servers); the app falls back to `data-api.binance.vision` automatically.
- Live India data needs your own Angel One SmartAPI app (free) or Kite Connect subscription, plus a daily sign-in. Live order placement is implemented for Kite only and is off by default; Angel One is data, candles and holdings.
- Angel One quotes refresh by REST polling (5 s); its WebSocket 2.0 stream is not wired in yet.
- Strategies, settings and the paper book persist in the browser (localStorage); there is no server database yet.
- The Gemini explanation is optional and only appears when `GEMINI_API_KEY` is set.
- The app uses server API routes, so it needs a Node host (Vercel, Render, a VM); GitHub Pages can only serve static files and cannot run it.

## Disclaimer

TradingWave is software, not investment advice. Trading carries risk of loss. Live order placement is your responsibility and is disabled by default.
