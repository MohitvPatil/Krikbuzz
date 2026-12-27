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

export interface StoredUser extends User {
  passwordHash: string;
}

export interface PushSubscriptionRecord {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface MatchRepository {
  ensureInitialized(): Promise<void>;

  // Users
  findUserByEmail(email: string): Promise<StoredUser | null>;
  findUserById(id: string): Promise<User | null>;
  createUser(input: {
    id: string;
    email: string;
    passwordHash: string;
    name: string;
    role: UserRole;
  }): Promise<User>;

  // Matches
  listMatches(): Promise<MatchInfo[]>;
  getMatchById(id: string): Promise<MatchInfo | null>;
  advanceMatchCycle(matchId: string): Promise<MatchInfo>;

  // Balls
  appendBall(
    matchId: string,
    ball: Omit<BallEvent, "id" | "seq" | "createdAt">
  ): Promise<BallEvent>;
  getBallsSince(matchId: string, sinceSeq: number): Promise<BallEvent[]>;
  getCycleBalls(matchId: string, cycleId: number): Promise<BallEvent[]>;
  getAllCurrentCycleBalls(): Promise<Map<string, BallEvent[]>>;
  updateBallCommentary(ballId: string, commentary: string): Promise<void>;

  // Predictions & Leaderboard
  createPrediction(input: {
    id: string;
    matchId: string;
    cycleId: number;
    userId: string;
    innings: number;
    over: number;
    bucket: PredictionBucket;
  }): Promise<PredictionRecord>;
  getUserPredictions(
    matchId: string,
    cycleId: number,
    userId: string
  ): Promise<PredictionRecord[]>;
  scorePredictionsForOver(
    matchId: string,
    cycleId: number,
    innings: number,
    over: number,
    actualRuns: number
  ): Promise<number>;
  getLeaderboard(matchId: string, cycleId?: number): Promise<LeaderboardEntry[]>;

  // Chat
  createChatMessage(input: {
    id: string;
    matchId: string;
    userId: string;
    userName: string;
    text: string;
  }): Promise<ChatMessage>;
  getRecentChatMessages(matchId: string, limit?: number): Promise<ChatMessage[]>;

  // Innings summaries
  saveInningsSummary(summary: InningsSummary): Promise<void>;
  getInningsSummaries(
    matchId: string,
    cycleId: number
  ): Promise<InningsSummary[]>;

  // Push subscriptions
  savePushSubscription(sub: {
    id: string;
    userId?: string | null;
    endpoint: string;
    p256dh: string;
    auth: string;
  }): Promise<void>;
  deletePushSubscription(endpoint: string): Promise<void>;
  listPushSubscriptions(): Promise<PushSubscriptionRecord[]>;
}
