export type UserRole = "fan" | "admin";

export type MatchFormat = "T20" | "ODI" | "TEST";

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt?: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export type ExtrasType = "none" | "wide" | "noball" | "bye" | "legbye";

export interface BallEvent {
  id: string;
  matchId: string;
  seq: number;
  cycleId: number;
  innings: number;
  over: number;
  ballInOver: number;
  batsman: string;
  nonStriker: string;
  bowler: string;
  runsBat: number;
  extrasType: ExtrasType;
  extrasRuns: number;
  totalRuns: number;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: string | null;
  dismissedPlayer: string | null;
  battingTeam: string;
  bowlingTeam: string;
  commentary: string | null;
  createdAt: string;
}

export interface BatterStat {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal: string | null;
}

export interface BowlerStat {
  name: string;
  legalBalls: number;
  overs: string;
  runsConceded: number;
  wickets: number;
  economy: number;
}

export interface InningsScorecard {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: number;
  batting: BatterStat[];
  bowling: BowlerStat[];
  completed: boolean;
}

export interface MatchScorecard {
  matchId: string;
  cycleId: number;
  currentInnings: number;
  currentOver: number; // 1-indexed over currently in progress or about to start
  activeOverStarted: boolean;
  target: number | null;
  requiredRuns: number | null;
  ballsRemaining: number | null;
  requiredRunRate: number | null;
  resultText: string | null;
  innings: InningsScorecard[];
  currentStriker: string | null;
  currentNonStriker: string | null;
  currentBowler: string | null;
  lastBallSeq: number;
}

export interface MatchInfo {
  id: string;
  title: string;
  format: MatchFormat;
  inningsLimit: number;
  teamA: string;
  teamAShort: string;
  teamB: string;
  teamBShort: string;
  oversLimit: number;
  status: "upcoming" | "live" | "completed";
  currentCycle: number;
  lastSeq: number;
  venue: string | null;
  scheduledAt?: string | null;
  scorecard?: MatchScorecard;
}

export type PredictionBucket = "0-5" | "6-10" | "11+";

export interface PredictionRecord {
  id: string;
  matchId: string;
  cycleId: number;
  userId: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  status: "pending" | "scored";
  actualRuns: number | null;
  pointsAwarded: number;
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  predictionsCount: number;
  exactHits: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

export interface InningsSummary {
  matchId: string;
  cycleId: number;
  innings: number;
  battingTeam: string;
  scoreText: string;
  highlights: string[];
  createdAt: string;
}
