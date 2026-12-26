import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import type {
  BallEvent,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchInfo,
  PredictionBucket,
  PredictionRecord,
  User,
  UserRole,
} from "@/lib/cricket/types";
import { calculatePredictionPoints } from "@/lib/predictions";
import type {
  MatchRepository,
  PushSubscriptionRecord,
  StoredUser,
} from "./repository";
import { DEFAULT_MATCHES } from "./seed";

interface FileDbState {
  initialized: boolean;
  dataDir: string;
  users: StoredUser[];
  matches: MatchInfo[];
  balls: BallEvent[];
  predictions: PredictionRecord[];
  chatMessages: ChatMessage[];
  inningsSummaries: InningsSummary[];
  pushSubscriptions: Array<PushSubscriptionRecord & { id: string; userId: string | null }>;
}

const globalForFileDb = globalThis as unknown as {
  __krikbuzzFileDb?: FileDbState;
  __krikbuzzFileWriteQueues?: Map<string, Promise<void>>;
};

function getWriteQueues(): Map<string, Promise<void>> {
  if (!globalForFileDb.__krikbuzzFileWriteQueues) {
    globalForFileDb.__krikbuzzFileWriteQueues = new Map();
  }
  return globalForFileDb.__krikbuzzFileWriteQueues;
}

function getDataDir(): string {
  return path.resolve(process.cwd(), process.env.DATA_DIR?.trim() || "data");
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, "utf8");
    if (!raw.trim()) return fallback;
    return JSON.parse(raw) as T;
  } catch (err) {
    console.warn(
      `[Krikbuzz DB] Failed to parse ${path.basename(filePath)}, resetting fallback:`,
      (err as Error).message
    );
    return fallback;
  }
}

function writeJsonAtomicSync(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
}

const globalForPendingWrites = globalThis as unknown as {
  __krikbuzzLatestSnapshots?: Map<string, unknown>;
};

function getLatestSnapshots(): Map<string, unknown> {
  if (!globalForPendingWrites.__krikbuzzLatestSnapshots) {
    globalForPendingWrites.__krikbuzzLatestSnapshots = new Map();
  }
  return globalForPendingWrites.__krikbuzzLatestSnapshots;
}

function enqueuePersist(
  dataDir: string,
  filename: string,
  snapshot: unknown
): Promise<void> {
  const queues = getWriteQueues();
  const latestMap = getLatestSnapshots();
  const fullPath = path.join(dataDir, filename);

  // Store latest snapshot so bursts of writes in the same tick coalesce cleanly
  latestMap.set(fullPath, snapshot);

  const prev = queues.get(fullPath) ?? Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(async () => {
      const latest = latestMap.get(fullPath);
      if (latest === undefined) return;
      // Consume latest snapshot; newer callers before write completes will enqueue another pass
      latestMap.delete(fullPath);
      await fs.promises.mkdir(dataDir, { recursive: true });
      const json =
        filename === "balls.json"
          ? JSON.stringify(latest)
          : JSON.stringify(latest, null, 2);
      await fs.promises.writeFile(fullPath, json, "utf8");
    });

  queues.set(fullPath, next);
  return next;
}

export class FileRepository implements MatchRepository {
  private customDataDir?: string;

  constructor(customDataDir?: string) {
    this.customDataDir = customDataDir;
  }

  private getState(): FileDbState {
    const dir = this.customDataDir
      ? path.resolve(this.customDataDir)
      : getDataDir();

    if (
      !globalForFileDb.__krikbuzzFileDb ||
      globalForFileDb.__krikbuzzFileDb.dataDir !== dir
    ) {
      globalForFileDb.__krikbuzzFileDb = {
        initialized: false,
        dataDir: dir,
        users: [],
        matches: [],
        balls: [],
        predictions: [],
        chatMessages: [],
        inningsSummaries: [],
        pushSubscriptions: [],
      };
    }
    return globalForFileDb.__krikbuzzFileDb;
  }

  async ensureInitialized(): Promise<void> {
    const state = this.getState();
    if (state.initialized) return;

    const dir = state.dataDir;
    fs.mkdirSync(dir, { recursive: true });

    state.users = readJsonFile<StoredUser[]>(path.join(dir, "users.json"), []);
    state.matches = readJsonFile<MatchInfo[]>(path.join(dir, "matches.json"), []);
    state.balls = readJsonFile<BallEvent[]>(path.join(dir, "balls.json"), []);
    state.predictions = readJsonFile<PredictionRecord[]>(
      path.join(dir, "predictions.json"),
      []
    );
    state.chatMessages = readJsonFile<ChatMessage[]>(
      path.join(dir, "chat.json"),
      []
    );
    state.inningsSummaries = [];
    state.pushSubscriptions = [];

    let matchesChanged = false;

    // Backfill format & inningsLimit on any existing matches and drop obsolete empty practice entry
    const filteredMatches = state.matches.filter(
      (m) => !(m.id === "ind-eng-2" && m.lastSeq === 0)
    );
    if (filteredMatches.length !== state.matches.length) {
      state.matches = filteredMatches;
      matchesChanged = true;
    }

    for (const existing of state.matches) {
      const seed = DEFAULT_MATCHES.find((s) => s.id === existing.id);
      if (!existing.format) {
        existing.format = seed?.format || "T20";
        matchesChanged = true;
      }
      if (!existing.inningsLimit) {
        existing.inningsLimit =
          seed?.inningsLimit ?? (existing.format === "TEST" ? 4 : 2);
        matchesChanged = true;
      }
      if (existing.scheduledAt === undefined) {
        existing.scheduledAt = seed?.scheduledAt ?? null;
        matchesChanged = true;
      }
      if (
        existing.id === "demo" &&
        seed &&
        existing.oversLimit === 5 &&
        seed.oversLimit === 20
      ) {
        existing.oversLimit = 20;
        matchesChanged = true;
      }
      if (existing.id === "demo" && existing.title.includes("Demo")) {
        existing.title = "India vs Australia";
        matchesChanged = true;
      }
    }

    for (const seedMatch of DEFAULT_MATCHES) {
      if (!state.matches.some((m) => m.id === seedMatch.id)) {
        state.matches.push({ ...seedMatch });
        matchesChanged = true;
      }
    }

    // Prune stale cycles & ensure every match's active cycle stays consistent with balls.json
    const activeCycleByMatch = new Map(
      state.matches.map((m) => [m.id, m.currentCycle])
    );
    const seenKeys = new Set<string>();
    const activeCycleBallsByMatch = new Map<string, BallEvent[]>();
    for (const ball of state.balls) {
      const currentCycle = activeCycleByMatch.get(ball.matchId);
      if (currentCycle === undefined || ball.cycleId !== currentCycle) continue;
      const dedupeKey = `${ball.matchId}:${ball.cycleId}:${ball.seq}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      let list = activeCycleBallsByMatch.get(ball.matchId);
      if (!list) {
        list = [];
        activeCycleBallsByMatch.set(ball.matchId, list);
      }
      list.push(ball);
    }

    const cleanedBalls: BallEvent[] = [];
    for (const m of state.matches) {
      const list = (activeCycleBallsByMatch.get(m.id) || []).sort(
        (a, b) => a.seq - b.seq
      );
      if (list.length === 0) {
        if (m.lastSeq > 0) {
          m.currentCycle = 1;
          m.lastSeq = 0;
          matchesChanged = true;
        }
        continue;
      }

      // If old corrupt runs with the same cycleId were concatenated, keep from the last inning-1 start
      let cutIdx = 0;
      for (let i = 1; i < list.length; i++) {
        const prev = list[i - 1];
        const curr = list[i];
        if (
          curr.innings < prev.innings ||
          (curr.innings === prev.innings && curr.over < prev.over)
        ) {
          cutIdx = i;
        }
      }
      const contiguous = list.slice(cutIdx);
      cleanedBalls.push(...contiguous);

      const maxSeq = contiguous[contiguous.length - 1].seq;
      if (maxSeq > m.lastSeq) {
        m.lastSeq = maxSeq;
        matchesChanged = true;
      }
    }

    const ballsChanged = cleanedBalls.length !== state.balls.length;
    state.balls = cleanedBalls;

    if (ballsChanged) {
      writeJsonAtomicSync(path.join(dir, "balls.json"), state.balls);
    }

    if (matchesChanged) {
      writeJsonAtomicSync(path.join(dir, "matches.json"), state.matches);
    }

    const adminEmail = (
      process.env.ADMIN_EMAIL || "admin@krikbuzz.live"
    ).toLowerCase();
    if (!state.users.some((u) => u.email.toLowerCase() === adminEmail)) {
      const passwordHash = await bcrypt.hash(
        process.env.ADMIN_PASSWORD || "AdminPass123!",
        10
      );
      state.users.push({
        id: crypto.randomUUID(),
        email: adminEmail,
        passwordHash,
        name: process.env.ADMIN_NAME || "Match Admin",
        role: "admin",
        createdAt: new Date().toISOString(),
      });
      writeJsonAtomicSync(path.join(dir, "users.json"), state.users);
    }

    // Ensure only core persistent collection files exist in /data
    for (const [filename, data] of [
      ["balls.json", state.balls],
      ["predictions.json", state.predictions],
      ["chat.json", state.chatMessages],
    ] as const) {
      const p = path.join(dir, filename);
      if (!fs.existsSync(p)) {
        writeJsonAtomicSync(p, data);
      }
    }

    state.initialized = true;
  }

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    await this.ensureInitialized();
    const normalized = email.trim().toLowerCase();
    return (
      this.getState().users.find(
        (u) => u.email.toLowerCase() === normalized
      ) || null
    );
  }

  async findUserById(id: string): Promise<User | null> {
    await this.ensureInitialized();
    const user = this.getState().users.find((u) => u.id === id);
    if (!user) return null;
    const { passwordHash: _, ...safe } = user;
    return safe;
  }

  async createUser(input: {
    id: string;
    email: string;
    passwordHash: string;
    name: string;
    role: UserRole;
  }): Promise<User> {
    await this.ensureInitialized();
    const state = this.getState();
    const normalized = input.email.trim().toLowerCase();

    if (state.users.some((u) => u.email.toLowerCase() === normalized)) {
      const err = new Error("Email already exists");
      (err as Error & { code: string }).code = "EMAIL_EXISTS";
      throw err;
    }

    const stored: StoredUser = {
      id: input.id,
      email: normalized,
      passwordHash: input.passwordHash,
      name: input.name.trim(),
      role: input.role,
      createdAt: new Date().toISOString(),
    };
    state.users.push(stored);
    await enqueuePersist(state.dataDir, "users.json", [...state.users]);

    const { passwordHash: _, ...safe } = stored;
    return safe;
  }

  async listMatches(): Promise<MatchInfo[]> {
    await this.ensureInitialized();
    return this.getState().matches.map((m) => ({ ...m }));
  }

  async getMatchById(id: string): Promise<MatchInfo | null> {
    await this.ensureInitialized();
    const match = this.getState().matches.find((m) => m.id === id);
    return match ? { ...match } : null;
  }

  async advanceMatchCycle(matchId: string): Promise<MatchInfo> {
    await this.ensureInitialized();
    const state = this.getState();
    const match = state.matches.find((m) => m.id === matchId);
    if (!match) {
      throw new Error(`Match not found: ${matchId}`);
    }
    match.currentCycle += 1;
    match.status = "live";

    // Prune older cycles so balls.json stays fast and compact
    state.balls = state.balls.filter(
      (b) => b.matchId !== matchId || b.cycleId >= match.currentCycle
    );

    await Promise.all([
      enqueuePersist(
        state.dataDir,
        "matches.json",
        state.matches.map((m) => ({ ...m }))
      ),
      enqueuePersist(state.dataDir, "balls.json", [...state.balls]),
    ]);
    return { ...match };
  }

  async appendBall(
    matchId: string,
    ballInput: Omit<BallEvent, "id" | "seq" | "createdAt">
  ): Promise<BallEvent> {
    await this.ensureInitialized();
    const state = this.getState();
    const match = state.matches.find((m) => m.id === matchId);
    if (!match) {
      throw new Error(`Match not found: ${matchId}`);
    }

    match.lastSeq += 1;
    const ball: BallEvent = {
      ...ballInput,
      id: crypto.randomUUID(),
      seq: match.lastSeq,
      createdAt: new Date().toISOString(),
    };
    state.balls.push(ball);

    await Promise.all([
      enqueuePersist(
        state.dataDir,
        "matches.json",
        state.matches.map((m) => ({ ...m }))
      ),
      enqueuePersist(state.dataDir, "balls.json", [...state.balls]),
    ]);

    return { ...ball };
  }

  async getBallsSince(matchId: string, sinceSeq: number): Promise<BallEvent[]> {
    await this.ensureInitialized();
    return this.getState()
      .balls.filter((b) => b.matchId === matchId && b.seq > sinceSeq)
      .sort((a, b) => a.seq - b.seq)
      .map((b) => ({ ...b }));
  }

  async getCycleBalls(matchId: string, cycleId: number): Promise<BallEvent[]> {
    await this.ensureInitialized();
    return this.getState()
      .balls.filter((b) => b.matchId === matchId && b.cycleId === cycleId)
      .sort((a, b) => a.seq - b.seq)
      .map((b) => ({ ...b }));
  }

  async updateBallCommentary(
    ballId: string,
    commentary: string
  ): Promise<void> {
    await this.ensureInitialized();
    const state = this.getState();
    const ball = state.balls.find((b) => b.id === ballId);
    if (ball) {
      ball.commentary = commentary;
      await enqueuePersist(state.dataDir, "balls.json", [...state.balls]);
    }
  }

  async createPrediction(input: {
    id: string;
    matchId: string;
    cycleId: number;
    userId: string;
    innings: number;
    over: number;
    bucket: PredictionBucket;
  }): Promise<PredictionRecord> {
    await this.ensureInitialized();
    const state = this.getState();

    const dup = state.predictions.find(
      (p) =>
        p.matchId === input.matchId &&
        p.cycleId === input.cycleId &&
        p.userId === input.userId &&
        p.innings === input.innings &&
        p.over === input.over
    );
    if (dup) {
      const err = new Error("Prediction already exists for this over");
      (err as Error & { code: string }).code = "DUPLICATE_PREDICTION";
      throw err;
    }

    const record: PredictionRecord = {
      id: input.id,
      matchId: input.matchId,
      cycleId: input.cycleId,
      userId: input.userId,
      innings: input.innings,
      over: input.over,
      bucket: input.bucket,
      status: "pending",
      actualRuns: null,
      pointsAwarded: 0,
      createdAt: new Date().toISOString(),
    };
    state.predictions.push(record);
    await enqueuePersist(state.dataDir, "predictions.json", [
      ...state.predictions,
    ]);
    return { ...record };
  }

  async getUserPredictions(
    matchId: string,
    cycleId: number,
    userId: string
  ): Promise<PredictionRecord[]> {
    await this.ensureInitialized();
    return this.getState()
      .predictions.filter(
        (p) =>
          p.matchId === matchId &&
          p.cycleId === cycleId &&
          p.userId === userId
      )
      .sort((a, b) => a.innings - b.innings || a.over - b.over)
      .map((p) => ({ ...p }));
  }

  async scorePredictionsForOver(
    matchId: string,
    cycleId: number,
    innings: number,
    over: number,
    actualRuns: number
  ): Promise<number> {
    await this.ensureInitialized();
    const state = this.getState();
    let count = 0;

    for (const p of state.predictions) {
      if (
        p.matchId === matchId &&
        p.cycleId === cycleId &&
        p.innings === innings &&
        p.over === over &&
        p.status === "pending"
      ) {
        p.actualRuns = actualRuns;
        p.pointsAwarded = calculatePredictionPoints(p.bucket, actualRuns);
        p.status = "scored";
        count += 1;
      }
    }

    if (count > 0) {
      await enqueuePersist(
        state.dataDir,
        "predictions.json",
        state.predictions.map((p) => ({ ...p }))
      );
    }
    return count;
  }

  async getLeaderboard(
    matchId: string,
    cycleId?: number
  ): Promise<LeaderboardEntry[]> {
    await this.ensureInitialized();
    const state = this.getState();
    const agg = new Map<
      string,
      { points: number; predictionsCount: number; exactHits: number }
    >();

    for (const p of state.predictions) {
      if (p.matchId !== matchId) continue;
      if (cycleId !== undefined && p.cycleId !== cycleId) continue;
      const entry = agg.get(p.userId) || {
        points: 0,
        predictionsCount: 0,
        exactHits: 0,
      };
      entry.predictionsCount += 1;
      entry.points += p.pointsAwarded;
      if (p.pointsAwarded === 10) entry.exactHits += 1;
      agg.set(p.userId, entry);
    }

    const rows: LeaderboardEntry[] = [];
    for (const [userId, stats] of agg.entries()) {
      const user = state.users.find((u) => u.id === userId);
      rows.push({
        rank: 0,
        userId,
        name: user?.name || "Fan",
        points: stats.points,
        predictionsCount: stats.predictionsCount,
        exactHits: stats.exactHits,
      });
    }

    rows.sort(
      (a, b) =>
        b.points - a.points ||
        b.exactHits - a.exactHits ||
        a.name.localeCompare(b.name)
    );
    rows.forEach((r, idx) => {
      r.rank = idx + 1;
    });
    return rows;
  }

  async createChatMessage(input: {
    id: string;
    matchId: string;
    userId: string;
    userName: string;
    text: string;
  }): Promise<ChatMessage> {
    await this.ensureInitialized();
    const state = this.getState();
    const msg: ChatMessage = {
      id: input.id,
      matchId: input.matchId,
      userId: input.userId,
      userName: input.userName,
      text: input.text,
      createdAt: new Date().toISOString(),
    };
    state.chatMessages.push(msg);
    await enqueuePersist(state.dataDir, "chat.json", [...state.chatMessages]);
    return { ...msg };
  }

  async getRecentChatMessages(
    matchId: string,
    limit = 50
  ): Promise<ChatMessage[]> {
    await this.ensureInitialized();
    return this.getState()
      .chatMessages.filter((m) => m.matchId === matchId)
      .slice(-limit)
      .map((m) => ({ ...m }));
  }

  async saveInningsSummary(summary: InningsSummary): Promise<void> {
    await this.ensureInitialized();
    const state = this.getState();
    const idx = state.inningsSummaries.findIndex(
      (s) =>
        s.matchId === summary.matchId &&
        s.cycleId === summary.cycleId &&
        s.innings === summary.innings
    );
    if (idx >= 0) {
      state.inningsSummaries[idx] = { ...summary };
    } else {
      state.inningsSummaries.push({ ...summary });
    }
  }

  async getInningsSummaries(
    matchId: string,
    cycleId: number
  ): Promise<InningsSummary[]> {
    await this.ensureInitialized();
    return this.getState()
      .inningsSummaries.filter(
        (s) => s.matchId === matchId && s.cycleId === cycleId
      )
      .sort((a, b) => a.innings - b.innings)
      .map((s) => ({ ...s }));
  }

  async savePushSubscription(sub: {
    id: string;
    userId?: string | null;
    endpoint: string;
    p256dh: string;
    auth: string;
  }): Promise<void> {
    await this.ensureInitialized();
    const state = this.getState();
    const idx = state.pushSubscriptions.findIndex(
      (s) => s.endpoint === sub.endpoint
    );
    const entry = {
      id: sub.id,
      userId: sub.userId ?? null,
      endpoint: sub.endpoint,
      p256dh: sub.p256dh,
      auth: sub.auth,
    };
    if (idx >= 0) {
      state.pushSubscriptions[idx] = entry;
    } else {
      state.pushSubscriptions.push(entry);
    }
  }

  async deletePushSubscription(endpoint: string): Promise<void> {
    await this.ensureInitialized();
    const state = this.getState();
    state.pushSubscriptions = state.pushSubscriptions.filter(
      (s) => s.endpoint !== endpoint
    );
  }

  async listPushSubscriptions(): Promise<PushSubscriptionRecord[]> {
    await this.ensureInitialized();
    return this.getState().pushSubscriptions.map((s) => ({
      endpoint: s.endpoint,
      p256dh: s.p256dh,
      auth: s.auth,
    }));
  }
}
