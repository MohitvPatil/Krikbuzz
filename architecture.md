# Krikbuzz Live — Architecture & Walkthrough Notes

## 1. How a Reconnecting Fan Gets Missed Balls (Zero-Gap Replay)
1. Every client tracks `lastSeq` in memory (and `localStorage` snapshot).
2. On reconnect, the client opens `/ws?matchId=<id>&since=<lastSeq>`.
3. Inside `WsHub.handleConnection` (`src/lib/ws/hub.ts`), before awaiting the database query, the server registers the client in `replaying = true` mode with an in-memory `pendingQueue`.
4. Any live ball published while the Oracle DB query `WHERE match_id = :id AND seq > :since ORDER BY seq ASC` is running is buffered into `pendingQueue` rather than dropped or sent out of order.
5. Once DB replay completes, the server drains `pendingQueue`, deduplicating any ball where `event.seq <= session.lastSentSeq`, then flips `replaying = false` for direct live streaming.
6. HTTP fallback: `GET /api/matches/:id/balls?since=<seq>` uses the exact same indexed query (`idx_balls_match_cycle_seq`).

## 2. How We Stop the AI from Inventing Stats
- **Ball Commentary (M6a):** Triggered asynchronously (`postBallHooks.onCommentary`) after the ball has already been saved and broadcast over WebSocket. Gemini receives only the single ball's structured JSON plus the exact team score string, with a 3.5s timeout and deterministic template fallback.
- **Ask the Match (M6b):** `buildMatchFactContext` (`src/lib/ai/ask.ts`) computes all totals, strike rates, economies, top scorers, and wicket-takers deterministically from Oracle DB `balls`. Gemini is called with `temperature: 0` and strict instructions to cite only the provided JSON and refuse anything missing (salaries, weather, future outcomes, unrecorded players).
- **Moderation (M5):** Fast deterministic regex safety net + Gemini JSON classifier returning `HTTP 422` for abusive messages before persistence.

## 3. What Breaks First at 100,000 Fans (and How to Scale)
1. **Single-process WebSocket memory & event-loop saturation:** 100k concurrent TLS/WS sockets on one Node process hits file-descriptor limits, RAM (~50–100 MB+ just for buffers, plus JSON serialization per client), and `JSON.stringify` broadcast CPU spikes.
   - *Fix:* Serialize the WS payload **once** per ball (already done in `WsHub.dispatchLocal`), fan out across many stateless WS edge nodes via Redis Pub/Sub (`G1`) or Kafka/NATS, and terminate TLS at a load balancer / edge proxy.
2. **Oracle Always Free DB connection/session limits (~20–30 sessions) on reconnect storms:** If 100k fans reconnect simultaneously after a stadium network blip, 100k `getBallsSince` SQL queries will exhaust the `oracledb` pool immediately.
   - *Fix:* Cache the latest ~200 balls and computed scorecard per match in Redis (or per-edge-node LRU ring buffer). Serve `since=<seq>` replays from Redis/in-memory ring buffer in <1 ms, hitting Oracle DB only on cold cache misses or archival queries.
3. **Database write contention & chat bursts:** Move rate-limit counters to Redis (`checkChatRateLimit` already uses Redis `ZSET`), batch/async-persist chat logs, and keep `/api/matches` behind short-TTL CDN/Redis caching.
