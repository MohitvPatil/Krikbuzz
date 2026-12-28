import crypto from "node:crypto";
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

interface MemoryState {
  initialized: boolean;
  users: Map<string, StoredUser>;
  matches: Map<string, MatchInfo>;
  balls: BallEvent[];
  predictions: PredictionRecord[];
  chatMessages: ChatMessage[];
  inningsSummaries: InningsSummary[];
  pushSubscriptions: Map<string, PushSubscriptionRecord>;
}

const globalForMemory = globalThis as unknown as {
  __krikbuzzMemoryState?: MemoryState;
};

function getState(): MemoryState {
  if (!globalForMemory.__krikbuzzMemoryState) {
    globalForMemory.__krikbuzzMemoryState = {
      initialized: false,
      users: new Map(),
      matches: new Map(),
      balls: [],
      predictions: [],
      chatMessages: [],
      inningsSummaries: [],
      pushSubscriptions: new Map(),
    };
  }
  return globalForMemory.__krikbuzzMemoryState;
}

export class MemoryRepository implements MatchRepository {
  async ensureInitialized(): Promise<void> {
    const state = getState();
    if (state.initialized) return;
    state.initialized = true;

    for (const seedMatch of DEFAULT_MATCHES) {
      if (!state.matches.has(seedMatch.id)) {
        state.matches.set(seedMatch.id, { ...seedMatch });
      }
    }

    const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD?.trim();
    if (adminEmail && adminPassword) {
      const existingAdmin = await this.findUserByEmail(adminEmail);
      if (!existingAdmin) {
        const passwordHash = await bcrypt.hash(adminPassword, 10);
        const id = crypto.randomUUID();
        state.users.set(id, {
          id,
          email: adminEmail,
          passwordHash,
          name: process.env.ADMIN_NAME?.trim() || "Match Admin",
          role: "admin",
          createdAt: new Date().toISOString(),
        });
      }
    }
  }

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const normalized = email.trim().toLowerCase();
    for (const user of getState().users.values()) {
      if (user.email.toLowerCase() === normalized) {
        return user;
      }
    }
    return null;
  }

  async findUserById(id: string): Promise<User | null> {
    const user = getState().users.get(id);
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
    const existing = await this.findUserByEmail(input.email);
    if (existing) {
      const err = new Error("Email already exists");
      (err as Error & { code: string }).code = "EMAIL_EXISTS";
      throw err;
    }
    const stored: StoredUser = {
      id: input.id,
      email: input.email.trim().toLowerCase(),
      passwordHash: input.passwordHash,
      name: input.name.trim(),
      role: input.role,
      createdAt: new Date().toISOString(),
    };
    getState().users.set(stored.id, stored);
    const { passwordHash: _, ...safe } = stored;
    return safe;
  }

  async listMatches(): Promise<MatchInfo[]> {
    await this.ensureInitialized();
    return Array.from(getState().matches.values()).map((m) => ({ ...m }));
  }

  async getMatchById(id: string): Promise<MatchInfo | null> {
    await this.ensureInitialized();
    const match = getState().matches.get(id);
    return match ? { ...match } : null;
  }

  async advanceMatchCycle(matchId: string): Promise<MatchInfo> {
    const state = getState();
    const match = state.matches.get(matchId);
    if (!match) {
      throw new Error(`Match not found: ${matchId}`);
    }
    match.currentCycle += 1;
    match.status = "live";
    const keepFromCycle = match.currentCycle - 1;
    state.balls = state.balls.filter(
      (b) => b.matchId !== matchId || b.cycleId >= keepFromCycle
    );
    state.predictions = state.predictions.filter(
      (p) => p.matchId !== matchId || p.cycleId >= keepFromCycle
    );
    state.inningsSummaries = state.inningsSummaries.filter(
      (s) => s.matchId !== matchId || s.cycleId >= keepFromCycle
    );
    return { ...match };
  }

  async appendBall(
    matchId: string,
    ballInput: Omit<BallEvent, "id" | "seq" | "createdAt">
  ): Promise<BallEvent> {
    await this.ensureInitialized();
    const state = getState();
    const match = state.matches.get(matchId);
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
    return { ...ball };
  }

  async getBallsSince(matchId: string, sinceSeq: number): Promise<BallEvent[]> {
    return getState()
      .balls.filter((b) => b.matchId === matchId && b.seq > sinceSeq)
      .sort((a, b) => a.seq - b.seq)
      .map((b) => ({ ...b }));
  }

  async getCycleBalls(matchId: string, cycleId: number): Promise<BallEvent[]> {
    return getState()
      .balls.filter((b) => b.matchId === matchId && b.cycleId === cycleId)
      .sort((a, b) => a.seq - b.seq)
      .map((b) => ({ ...b }));
  }

  async getAllCurrentCycleBalls(): Promise<Map<string, BallEvent[]>> {
    await this.ensureInitialized();
    const state = getState();
    const grouped = new Map<string, BallEvent[]>();
    for (const match of state.matches.values()) {
      grouped.set(match.id, []);
    }
    const sorted = state.balls
      .filter((b) => {
        const m = state.matches.get(b.matchId);
        return m && b.cycleId === m.currentCycle;
      })
      .sort((a, b) => a.seq - b.seq);
    for (const b of sorted) {
      const list = grouped.get(b.matchId) ?? [];
      list.push({ ...b });
      grouped.set(b.matchId, list);
    }
    return grouped;
  }

  async updateBallCommentary(
    ballId: string,
    commentary: string
  ): Promise<void> {
    const ball = getState().balls.find((b) => b.id === ballId);
    if (ball) {
      ball.commentary = commentary;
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
    const state = getState();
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
    return { ...record };
  }

  async getUserPredictions(
    matchId: string,
    cycleId: number,
    userId: string
  ): Promise<PredictionRecord[]> {
    return getState()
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
    let count = 0;
    for (const p of getState().predictions) {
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
    return count;
  }

  async getLeaderboard(
    matchId: string,
    cycleId?: number
  ): Promise<LeaderboardEntry[]> {
    const state = getState();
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
      const user = state.users.get(userId);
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
    const msg: ChatMessage = {
      id: input.id,
      matchId: input.matchId,
      userId: input.userId,
      userName: input.userName,
      text: input.text,
      createdAt: new Date().toISOString(),
    };
    getState().chatMessages.push(msg);
    return { ...msg };
  }

  async getRecentChatMessages(
    matchId: string,
    limit = 50
  ): Promise<ChatMessage[]> {
    return getState()
      .chatMessages.filter((m) => m.matchId === matchId)
      .slice(-limit)
      .map((m) => ({ ...m }));
  }

  async saveInningsSummary(summary: InningsSummary): Promise<void> {
    const state = getState();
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
    return getState()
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
    getState().pushSubscriptions.set(sub.endpoint, {
      endpoint: sub.endpoint,
      p256dh: sub.p256dh,
      auth: sub.auth,
    });
  }

  async deletePushSubscription(endpoint: string): Promise<void> {
    getState().pushSubscriptions.delete(endpoint);
  }

  async listPushSubscriptions(): Promise<PushSubscriptionRecord[]> {
    return Array.from(getState().pushSubscriptions.values());
  }
}
