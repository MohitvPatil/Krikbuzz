# Krikbuzz Live — Architecture & System Design

This document outlines the runtime architecture, realtime delivery guarantees, AI grounding safeguards, Oracle DB resilience strategies, and scaling characteristics of **Krikbuzz Live**.

---

## 1. System Overview

```mermaid
flowchart LR
    Client["Browser / PWA Client<br/>(useMatchLive + sw.js)"]
    WS["Custom Node + ws Hub<br/>(/ws?matchId=...&since=...)"]
    API["Next.js App Router API<br/>(/api/matches, /api/live/tick, ...)"]
    Sim["Simulator & Hooks<br/>(demo-runner, deliverBall)"]
    AI["Google Gemini API<br/>(Commentary, Ask, Moderation)"]
    DB[("Oracle Autonomous DB<br/>(oracledb Thin Pool)")]

    Client <-->|"Live WS / Replay"| WS
    Client <-->|"REST + Serverless Fallback"| API
    API --> Sim
    Sim -->|"Broadcast"| WS
    Sim -->|"Async Post-Ball Hooks"| AI
    WS -->|"Missed Balls Replay"| DB
    API --> DB
    Sim --> DB
```

### Dual-Mode Realtime Delivery (`useMatchSocket.ts`)
- **Primary (Persistent Node Server via `server.ts`):** Clients connect to `/ws?matchId=<id>&since=<lastSeq>`. Balls, commentary updates, chat messages, leaderboard updates, innings summaries, and cycle resets are pushed immediately.
- **Serverless Fallback (e.g., Vercel):** If the WebSocket upgrade fails twice and `/api/health` responds `200`, the client automatically transitions to HTTP polling (`/api/matches/:id/balls?since=<seq>`) paired with a throttled `POST /api/live/tick`.
- **Offline PWA Mode (`public/sw.js` + `localStorage`):** `sw.js` (`krikbuzz-live-v4`) caches static CSS/JS assets (with `ignoreSearch` fallback for dev cache-busting query strings) and HTML/API snapshots, while `useMatchLive` persists the latest scorecard and balls in `localStorage` so the UI remains readable and styled even when the server stops.

---

## 2. Zero-Gap Reconnect Replay

Every ball delivered in a match receives a strictly monotonic sequence number (`seq`) atomically via `UPDATE matches SET last_seq = last_seq + 1 RETURNING last_seq INTO :seq`.

```mermaid
sequenceDiagram
    participant C as Client (lastSeq = 10)
    participant H as WsHub (server)
    participant DB as Oracle DB

    C->>H: Connect /ws?matchId=demo&since=10
    Note over H: Register session with replaying=true & pendingQueue=[]
    H->>DB: SELECT ... WHERE match_id='demo' AND seq > 10 ORDER BY seq ASC
    par Live ball arrives mid-query
        H-->>H: Buffer seq 12 into session.pendingQueue
    end
    DB-->>H: Return seq 11
    H->>C: Send seq 11 (lastSentSeq = 11)
    H->>C: Drain pendingQueue -> Send seq 12 (dedupe seq <= 11)
    Note over H: Set replaying = false; stream live events directly
```

1. **Before** awaiting the database replay query, `WsHub.handleConnection` (`src/lib/ws/hub.ts`) registers the client in `replaying = true` mode with a per-session `pendingQueue`.
2. Any live ball published while the DB query is in flight is buffered in `pendingQueue` rather than dropped or sent out of order.
3. Once the DB query resolves, the hub sends missed balls, drains `pendingQueue` while deduplicating any `seq <= session.lastSentSeq`, and switches `replaying = false`.
4. **HTTP Fallback:** `GET /api/matches/:id/balls?since=<seq>` runs the exact same indexed query (`idx_balls_match_cycle_seq`).

---

## 3. Keeping AI Strictly Grounded (No Hallucinated Stats)

- **Deterministic Cricket Engine (`src/lib/cricket/engine.ts`):** All scores, overs (counting legal deliveries only), run rates, required run rates, batting/bowling figures, and fall-of-wickets are computed deterministically from persisted `balls` rows—never by an LLM.
- **Non-Blocking Ball Commentary (`src/lib/ai/commentary.ts`):** Triggered asynchronously (`postBallHooks.onCommentary`) *after* the ball is committed to the database and broadcast to clients. Gemini receives only the current delivery's structured payload and exact score string, protected by a 3.5s timeout and deterministic template fallback.
- **Ask the Match (`src/lib/ai/ask.ts`):** `buildMatchFactContext` computes the complete live scorecard, batting/bowling tables, top performers, and recent deliveries directly from DB state. Gemini runs at `temperature: 0` with strict instructions to cite only the provided JSON and refuse unrecorded, speculative, or future-outcome questions.
- **Chat Moderation (`src/lib/ai/moderate.ts`):** Combines an instant deterministic profanity/abuse filter with a Gemini JSON classifier (`HTTP 422` before persistence), alongside a sliding-window rate limiter (`5` messages per `10s`, returning `HTTP 429`).

---

## 4. Oracle Autonomous Database Connection & Query Design

Running Node.js `oracledb` Thin Mode against OCI Autonomous Database over public TLS introduces specific constraints (session burst throttling on `_high` services, NAT64/idle socket resets, and per-row CLOB fetches). The DB layer (`src/lib/db/oracle.ts` & `src/lib/db/oracle-repo.ts`) addresses these via:

1. **Controlled Pool & Fail-Fast Connect Retries:**
   - Default `poolMax` is `1` (configurable via `ORACLE_POOL_MAX`) with `poolMin: 0`, preventing concurrent cold TLS handshake bursts that trigger `NJS-521` / `NJS-501` drops on Always Free ADB.
   - `sanitizeConnectString` bounds OCI's default `(retry_count=20)(retry_delay=3)` down to `(retry_count=2)(retry_delay=1)` so `oracledb`'s serial background thread cannot stall queued requests past `queueTimeout` (`NJS-040`).
   - Transient network/channel codes (`NJS-500`, `NJS-501`, `NJS-521`, `ORA-03113/3114/3135`) trigger a safe pool reset (guarded against concurrent-reset races) and bounded retry, while `NJS-040` fails fast without tearing down healthy connections.
   - `ensureInitialized()` clears its cached promise on failure so a transient cold-start error never permanently bricks a warm container.
2. **Inline CLOB Reads & Batch Queries:**
   - Ball queries select `DBMS_LOB.SUBSTR(commentary, 4000, 1)` instead of raw `CLOB` locators, eliminating per-row LOB network round-trips.
   - `GET /api/matches` uses `getAllCurrentCycleBalls()` (`JOIN matches`) to load all matches' balls in a single query instead of `N` parallel per-match queries.

---

## 5. Scaling Bottlenecks at 100,000 Fans (and Next Steps)

1. **Single-Process WebSocket Memory & Event-Loop CPU:**
   - *Bottleneck:* 100k concurrent TLS/WS connections on one Node.js process hits OS file-descriptor limits, socket buffer memory, and event-loop broadcast pressure.
   - *Mitigation:* `WsHub.dispatchLocal` already serializes each outbound event **once** per broadcast. At 100k scale, terminate TLS at an edge load balancer, horizontally scale stateless WS gateway nodes backed by a Pub/Sub bus (Redis Pub/Sub or NATS/Kafka), and shard match rooms across nodes.
2. **Database Reconnect Storms:**
   - *Bottleneck:* 100k clients reconnecting simultaneously after a network blip would overwhelm Oracle Always Free session limits (~20–30 sessions).
   - *Mitigation:* Maintain a hot in-memory/Redis ring buffer of the latest ~200 balls and computed scorecard per match so `since=<seq>` replays and `/api/matches` reads serve in `<1ms` without hitting Oracle DB.
3. **Distributed Rate Limiting & Write Contention:**
   - *Bottleneck:* Per-process in-memory rate limits (`src/lib/chat/rate-limit.ts`) don't share state across multiple instances, and high-volume chat inserts compete for DB sessions.
   - *Mitigation:* Move sliding-window counters to Redis `ZSET`s, batch-insert chat messages asynchronously, and put short-TTL edge caching in front of read-heavy match endpoints.
