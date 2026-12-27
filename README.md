# Krikbuzz Live

A real-time, mobile-first AI cricket match centre built with **Next.js 15 (App Router)**, a **custom Node.js + `ws` server**, **Oracle Autonomous Database** (`oracledb` Thin Mode), and the **Google Gemini API**.

---

## Highlights

| Area | Capabilities |
| :--- | :--- |
| **Live Match Centre** | Ball-by-ball sequenced feed (`seq`), legal-ball overs, runs, wickets, partnerships, CRR/RRR, and full batting/bowling scorecards across **T20**, **ODI**, and **Test** formats (9 seeded matches; `India vs Australia` T20 live by default). |
| **Sub-Second Realtime & Replay** | Custom WebSocket hub (`/ws?matchId=<id>&since=<seq>`) with zero-gap reconnect replay, plus automatic HTTP polling + `/api/live/tick` fallback on serverless hosts (e.g. Vercel). |
| **Always-Live Simulator** | Background simulator (`demo-runner.ts`) delivers balls every `2500ms` for live matches and cycles seamlessly on completion; admin-only manual delivery via `POST /api/matches/:id/simulate`. |
| **Over Predictions & Leaderboard** | Pre-over bucket predictions (`0-5`, `6-10`, `11+`), locked once an over begins, 1 entry per fan per over, auto-scored on over completion (`10` pts exact, `3` pts adjacent). |
| **Moderated Fan Chat** | Realtime chat with a sliding-window `5 msg / 10s` rate limit (`HTTP 429`) and deterministic + Gemini abuse moderation (`HTTP 422`). |
| **Grounded Gemini AI** | Non-blocking ball commentary, strictly grounded **Ask the Match** Q&A (refuses speculative/unrecorded facts), and 3-highlight innings summaries. |
| **Auth & Roles** | Email/password signup and login (`bcryptjs` + `jose` JWT Bearer tokens) with server-enforced `fan` and `admin` roles. |
| **PWA & Push Alerts** | Offline scorecard & asset caching (`public/sw.js`), Web Push wicket alerts (`web-push`), and browser voice Q&A via the Web Speech API. |

---

## Tech Stack

- **Frontend:** Next.js 15 (App Router), React 19, Tailwind CSS v4, Lucide Icons
- **Realtime Server:** Node.js `http` + `ws` WebSocket server (`server.ts`) with serverless HTTP tick fallback
- **Database:** Oracle Autonomous Database (`oracledb` 6.x Thin Mode, 1-way TLS or mTLS wallet) + in-memory repository (`MemoryRepository`) for local/test runs
- **AI:** `@google/genai` (Gemini) with rate-limit cooldown, timeout guards, and deterministic fallbacks
- **Testing:** Vitest (`tests/unit`, `tests/contract`)

---

## Quick Start

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env` and fill in your values:
```bash
cp .env.example .env
```

Key environment variables:
- **`DB_MODE`**: Set to `oracle` to use Oracle Autonomous Database, or `memory` for an in-memory store (auto-falls back to `memory` if Oracle credentials are omitted).
- **`ORACLE_USER` / `ORACLE_PASSWORD` / `ORACLE_CONNECT_STRING`**: Oracle ADB credentials. Supports walletless **1-way TLS** (`protocol=tcps`, port `1521`) or **mTLS Wallet** (`ORACLE_WALLET_DIR` + `ORACLE_WALLET_PASSWORD`).
- **`GEMINI_API_KEY` / `GEMINI_MODEL` / `GEMINI_RPM_LIMIT`**: Enables Gemini commentary, Q&A, innings summaries, and chat moderation (falls back deterministically if unset).
- **`JWT_SECRET` & `ADMIN_*`**: Signing secret and seeded admin account credentials.
- **`ENABLE_DEMO_SIMULATOR` / `DEMO_BALL_INTERVAL_MS`**: Controls the automatic live ball feed (`2500ms` default).

### 3. Run Oracle DB migration & seed data
Imports schema tables/indexes plus initial seed fixtures from `/data` (`matches.json`, `users.json`, `balls.json`, `predictions.json`, `chat.json`):
```bash
npm run db:migrate
```

### 4. Start the server
```bash
# Development (custom HTTP + WebSocket server)
npm run dev

# Production build & start
npm run build
npm run start
```
Open [http://localhost:3000](http://localhost:3000).

> **Deploying to Vercel / Serverless:**
> Ensure your Oracle Autonomous Database **Access Control List (ACL)** permits your deployment's egress IPs (or `0.0.0.0/0` when using 1-way TLS), and set `ORACLE_*`, `JWT_SECRET`, and `GEMINI_API_KEY` in Vercel Environment Variables. Clients automatically switch from `/ws` to HTTP polling + `/api/live/tick`.

---

## API Overview

| Endpoint | Method(s) | Auth | Description |
| :--- | :--- | :--- | :--- |
| `/api/health` | `GET` | Public | Health check (`{ status: "ok" }`) |
| `/api/auth/signup` | `POST` | Public | Create a `fan` account and issue JWT |
| `/api/auth/login` | `POST` | Public | Authenticate user and issue JWT |
| `/api/auth/me` | `GET` | Bearer | Return authenticated user profile |
| `/api/matches` | `GET` | Public | List all matches with computed scorecards |
| `/api/matches/[id]` | `GET` | Public | Full match snapshot (balls, summaries, chat) |
| `/api/matches/[id]/balls?since=N` | `GET` | Public | Replay balls with `seq > N` |
| `/api/matches/[id]/simulate` | `POST` | Admin | Deliver a simulated/custom ball |
| `/api/matches/[id]/predictions` | `GET`, `POST` | Bearer | Fetch or submit over bucket predictions |
| `/api/matches/[id]/leaderboard` | `GET` | Public | Prediction points leaderboard |
| `/api/matches/[id]/chat` | `GET`, `POST` | Public / Bearer | Fetch or post moderated fan chat |
| `/api/matches/[id]/ask` | `POST` | Public | Grounded "Ask the Match" Q&A |
| `/api/live/tick` | `POST` | Public | Serverless throttled simulator tick |
| `/api/cron/keepalive` | `GET` | Optional `CRON_SECRET` | Vercel Cron keepalive (`SELECT 1 FROM DUAL` every 3 days) |
| `/api/push/subscribe` | `POST` | Optional | Register Web Push subscription |

---

## Project Structure

```text
├── data/                   # Seed & snapshot JSON files (matches, balls, predictions, chat, users)
├── public/                 # PWA manifest, icon, and offline Service Worker (sw.js)
├── scripts/                # Oracle DB schema migration & seed script (migrate.ts)
├── src/
│   ├── app/                # Next.js App Router pages & REST API route handlers
│   ├── components/         # MatchCentre, Scoreboard, BallFeed, ChatPanel, PredictionsPanel, AskMatch
│   ├── hooks/              # useMatchLive (WebSocket + HTTP polling + offline cache)
│   └── lib/
│       ├── ai/             # Gemini client, commentary, grounded Ask Q&A, innings summary, moderation
│       ├── chat/           # Sliding-window chat rate limiter
│       ├── cricket/        # Deterministic scorecard engine, teams, and domain types
│       ├── db/             # Repository interface, OracleRepository, MemoryRepository, pool manager
│       └── simulator/      # Ball delivery engine, demo-runner loop, post-ball hooks
├── tests/
│   ├── unit/               # Unit tests (cricket engine, predictions, AI guards, push, live tick)
│   └── contract/           # End-to-end HTTP + 50-client WebSocket contract suite
└── server.ts               # Custom HTTP + WebSocket server entrypoint
```

---

## Running Tests

```bash
# Unit tests (cricket engine, predictions, Gemini guards, push, live tick)
npm run test:unit

# End-to-end contract & 50-client WebSocket realtime suite
npm run test:contract

# Run all tests & TypeScript check
npm test
npx tsc --noEmit
```
