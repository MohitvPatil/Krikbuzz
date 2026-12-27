import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import oracledb from "oracledb";
import {
  BallEvent,
  ChatMessage,
  ExtrasType,
  InningsSummary,
  LeaderboardEntry,
  MatchFormat,
  MatchInfo,
  PredictionBucket,
  PredictionRecord,
  User,
  UserRole,
} from "@/lib/cricket/types";
import { calculatePredictionPoints } from "@/lib/predictions";
import { queryRows, withOracleConnection } from "./oracle";
import type {
  MatchRepository,
  PushSubscriptionRecord,
  StoredUser,
} from "./repository";
import { SCHEMA_STATEMENTS } from "./schema";
import { DEFAULT_MATCHES } from "./seed";

const ALREADY_EXISTS_CODES = new Set([955, 1430, 2261, 2260]);

const globalForInit = globalThis as unknown as {
  __krikbuzzOracleInitPromise?: Promise<void>;
};

function toIso(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  if (typeof val === "string") return val;
  return new Date().toISOString();
}

function mapBallRow(row: Record<string, unknown>): BallEvent {
  return {
    id: String(row.ID),
    matchId: String(row.MATCH_ID),
    seq: Number(row.SEQ),
    cycleId: Number(row.CYCLE_ID),
    innings: Number(row.INNINGS),
    over: Number(row.OVER_NUM),
    ballInOver: Number(row.BALL_IN_OVER),
    batsman: String(row.BATSMAN),
    nonStriker: String(row.NON_STRIKER),
    bowler: String(row.BOWLER),
    runsBat: Number(row.RUNS_BAT),
    extrasType: String(row.EXTRAS_TYPE) as ExtrasType,
    extrasRuns: Number(row.EXTRAS_RUNS),
    totalRuns: Number(row.TOTAL_RUNS),
    isLegal: Number(row.IS_LEGAL) === 1,
    isWicket: Number(row.IS_WICKET) === 1,
    wicketType: row.WICKET_TYPE ? String(row.WICKET_TYPE) : null,
    dismissedPlayer: row.DISMISSED_PLAYER ? String(row.DISMISSED_PLAYER) : null,
    battingTeam: String(row.BATTING_TEAM),
    bowlingTeam: String(row.BOWLING_TEAM),
    commentary: row.COMMENTARY ? String(row.COMMENTARY) : null,
    createdAt: toIso(row.CREATED_AT),
  };
}

function mapMatchRow(row: Record<string, unknown>): MatchInfo {
  const format = (row.FORMAT ? String(row.FORMAT) : "T20") as MatchFormat;
  return {
    id: String(row.ID),
    title: String(row.TITLE),
    format,
    inningsLimit: row.INNINGS_LIMIT
      ? Number(row.INNINGS_LIMIT)
      : format === "TEST"
        ? 4
        : 2,
    teamA: String(row.TEAM_A),
    teamAShort: String(row.TEAM_A_SHORT),
    teamB: String(row.TEAM_B),
    teamBShort: String(row.TEAM_B_SHORT),
    oversLimit: Number(row.OVERS_LIMIT),
    status: String(row.STATUS) as MatchInfo["status"],
    currentCycle: Number(row.CURRENT_CYCLE),
    lastSeq: Number(row.LAST_SEQ),
    venue: row.VENUE ? String(row.VENUE) : null,
    scheduledAt: row.SCHEDULED_AT ? String(row.SCHEDULED_AT) : null,
  };
}

export class OracleRepository implements MatchRepository {
  async ensureInitialized(): Promise<void> {
    if (!globalForInit.__krikbuzzOracleInitPromise) {
      globalForInit.__krikbuzzOracleInitPromise = this.initSchemaAndSeed().catch(
        (err) => {
          globalForInit.__krikbuzzOracleInitPromise = undefined;
          throw err;
        }
      );
    }
    return globalForInit.__krikbuzzOracleInitPromise;
  }

  private async initSchemaAndSeed(): Promise<void> {
    await withOracleConnection(async (conn) => {
      const adminEmail = (
        process.env.ADMIN_EMAIL || "admin@krikbuzz.live"
      ).toLowerCase();

      // Fast path for warm/serverless boots when schema & default seeds already exist
      try {
        const matchIdsRes = await conn.execute<{ ID: string }>(
          `SELECT id FROM matches`
        );
        const adminRes = await conn.execute<{ ID: string }>(
          `SELECT id FROM users WHERE LOWER(email) = LOWER(:email)`,
          { email: adminEmail }
        );
        const existingIds = new Set(
          (matchIdsRes.rows || []).map((r) => String(r.ID))
        );
        const allMatchesPresent = DEFAULT_MATCHES.every((m) =>
          existingIds.has(m.id)
        );
        if (allMatchesPresent && (adminRes.rows?.length ?? 0) > 0) {
          return;
        }
      } catch (err: unknown) {
        const oraErr = err as { errorNum?: number };
        if (oraErr.errorNum !== 942) {
          // Non-missing-table error on fast check -> fall through to full check
        }
      }

      const existingTablesRes = await conn.execute<{ TABLE_NAME: string }>(
        `SELECT table_name FROM user_tables`
      );
      const existingTables = new Set(
        (existingTablesRes.rows || []).map((r) => String(r.TABLE_NAME).toUpperCase())
      );

      const matchColsRes = await conn.execute<{ COLUMN_NAME: string }>(
        `SELECT column_name FROM user_tab_columns WHERE table_name = 'MATCHES'`
      );
      const existingMatchCols = new Set(
        (matchColsRes.rows || []).map((r) => String(r.COLUMN_NAME).toUpperCase())
      );

      const existingIndexesRes = await conn.execute<{ INDEX_NAME: string }>(
        `SELECT index_name FROM user_indexes`
      );
      const existingIndexes = new Set(
        (existingIndexesRes.rows || []).map((r) => String(r.INDEX_NAME).toUpperCase())
      );

      const requiredTables = [
        "USERS",
        "MATCHES",
        "BALLS",
        "PREDICTIONS",
        "CHAT_MESSAGES",
        "INNINGS_SUMMARIES",
        "PUSH_SUBSCRIPTIONS",
      ];
      const requiredMatchCols = ["FORMAT", "INNINGS_LIMIT", "SCHEDULED_AT"];
      const requiredIndexes = [
        "IDX_BALLS_MATCH_CYCLE_SEQ",
        "IDX_PRED_MATCH_OVER",
        "IDX_CHAT_MATCH_TIME",
      ];

      const needsSchemaDdl =
        requiredTables.some((t) => !existingTables.has(t)) ||
        requiredMatchCols.some((c) => !existingMatchCols.has(c)) ||
        requiredIndexes.some((idx) => !existingIndexes.has(idx));

      if (needsSchemaDdl) {
        for (const stmt of SCHEMA_STATEMENTS) {
          const upper = stmt.trim().toUpperCase();
          if (upper.startsWith("CREATE TABLE ")) {
            const tbl = upper.split(/\s+/)[2];
            if (tbl && existingTables.has(tbl)) continue;
          } else if (upper.startsWith("CREATE INDEX ")) {
            const idx = upper.split(/\s+/)[2];
            if (idx && existingIndexes.has(idx)) continue;
          } else if (upper.startsWith("ALTER TABLE MATCHES ADD (")) {
            const colMatch = upper.match(/ADD\s*\(\s*([A-Z0-9_]+)/);
            if (colMatch?.[1] && existingMatchCols.has(colMatch[1])) continue;
          }

          try {
            await conn.execute(stmt);
          } catch (err: unknown) {
            const oraErr = err as { errorNum?: number };
            if (
              oraErr.errorNum &&
              (ALREADY_EXISTS_CODES.has(oraErr.errorNum) || oraErr.errorNum === 54)
            ) {
              continue;
            }
            throw err;
          }
        }
      }

      const existingMatchIdsRes = await conn.execute<{ ID: string }>(
        `SELECT id FROM matches`
      );
      const existingMatchIds = new Set(
        (existingMatchIdsRes.rows || []).map((r) => String(r.ID))
      );

      for (const m of DEFAULT_MATCHES) {
        if (existingMatchIds.has(m.id)) continue;
        await conn.execute(
          `MERGE INTO matches t
           USING (SELECT :id AS id FROM DUAL) s
           ON (t.id = s.id)
           WHEN NOT MATCHED THEN
             INSERT (id, title, format, innings_limit, team_a, team_a_short, team_b, team_b_short, overs_limit, status, current_cycle, last_seq, venue, scheduled_at)
             VALUES (:id, :title, :format, :innings_limit, :team_a, :team_a_short, :team_b, :team_b_short, :overs_limit, :status, :current_cycle, :last_seq, :venue, :scheduled_at)`,
          {
            id: m.id,
            title: m.title,
            format: m.format,
            innings_limit: m.inningsLimit,
            team_a: m.teamA,
            team_a_short: m.teamAShort,
            team_b: m.teamB,
            team_b_short: m.teamBShort,
            overs_limit: m.oversLimit,
            status: m.status,
            current_cycle: m.currentCycle,
            last_seq: m.lastSeq,
            venue: m.venue,
            scheduled_at: m.scheduledAt ?? null,
          },
          { autoCommit: true }
        );
      }

      const adminCheck = await conn.execute<{ ID: string }>(
        `SELECT id FROM users WHERE LOWER(email) = LOWER(:email)`,
        { email: adminEmail }
      );
      if (!adminCheck.rows || adminCheck.rows.length === 0) {
        const passwordHash = await bcrypt.hash(
          process.env.ADMIN_PASSWORD || "AdminPass123!",
          10
        );

        await conn.execute(
          `MERGE INTO users u
           USING (SELECT :email AS email FROM DUAL) s
           ON (LOWER(u.email) = LOWER(s.email))
           WHEN NOT MATCHED THEN
             INSERT (id, email, password_hash, name, role)
             VALUES (:id, :email, :password_hash, :name, 'admin')`,
          {
            id: crypto.randomUUID(),
            email: adminEmail,
            password_hash: passwordHash,
            name: process.env.ADMIN_NAME || "Match Admin",
          },
          { autoCommit: true }
        );
      }
    });
  }

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const rows = await queryRows<Record<string, unknown>>(
      `SELECT id, email, password_hash, name, role, created_at
       FROM users
       WHERE LOWER(email) = LOWER(:email)`,
      { email: email.trim() }
    );
    const row = rows[0];
    if (!row) return null;
    return {
      id: String(row.ID),
      email: String(row.EMAIL),
      passwordHash: String(row.PASSWORD_HASH),
      name: String(row.NAME),
      role: String(row.ROLE) as UserRole,
      createdAt: toIso(row.CREATED_AT),
    };
  }

  async findUserById(id: string): Promise<User | null> {
    const rows = await queryRows<Record<string, unknown>>(
      `SELECT id, email, name, role, created_at FROM users WHERE id = :id`,
      { id }
    );
    const row = rows[0];
    if (!row) return null;
    return {
      id: String(row.ID),
      email: String(row.EMAIL),
      name: String(row.NAME),
      role: String(row.ROLE) as UserRole,
      createdAt: toIso(row.CREATED_AT),
    };
  }

  async createUser(input: {
    id: string;
    email: string;
    passwordHash: string;
    name: string;
    role: UserRole;
  }): Promise<User> {
    try {
      await withOracleConnection(async (conn) => {
        await conn.execute(
          `INSERT INTO users (id, email, password_hash, name, role)
           VALUES (:id, :email, :password_hash, :name, :role)`,
          {
            id: input.id,
            email: input.email.trim().toLowerCase(),
            password_hash: input.passwordHash,
            name: input.name.trim(),
            role: input.role,
          },
          { autoCommit: true }
        );
      });
    } catch (err: unknown) {
      const oraErr = err as { errorNum?: number };
      if (oraErr.errorNum === 1) {
        const dupErr = new Error("Email already exists");
        (dupErr as Error & { code: string }).code = "EMAIL_EXISTS";
        throw dupErr;
      }
      throw err;
    }

    return {
      id: input.id,
      email: input.email.trim().toLowerCase(),
      name: input.name.trim(),
      role: input.role,
      createdAt: new Date().toISOString(),
    };
  }

  async listMatches(): Promise<MatchInfo[]> {
    await this.ensureInitialized();
    const rows = await queryRows<Record<string, unknown>>(
      `SELECT id, title, format, innings_limit, team_a, team_a_short, team_b, team_b_short,
              overs_limit, status, current_cycle, last_seq, venue, scheduled_at
       FROM matches
       ORDER BY CASE WHEN id = 'demo' THEN 0 WHEN status = 'live' THEN 1 ELSE 2 END, id ASC`
    );
    return rows.map(mapMatchRow);
  }

  async getMatchById(id: string): Promise<MatchInfo | null> {
    await this.ensureInitialized();
    const rows = await queryRows<Record<string, unknown>>(
      `SELECT id, title, format, innings_limit, team_a, team_a_short, team_b, team_b_short,
              overs_limit, status, current_cycle, last_seq, venue, scheduled_at
       FROM matches
       WHERE id = :id`,
      { id }
    );
    return rows[0] ? mapMatchRow(rows[0]) : null;
  }

  async advanceMatchCycle(matchId: string): Promise<MatchInfo> {
    await withOracleConnection(async (conn) => {
      const cycleRes = await conn.execute<{ cycle: number[] }>(
        `UPDATE matches
         SET current_cycle = current_cycle + 1, status = 'live'
         WHERE id = :id
         RETURNING current_cycle INTO :cycle`,
        {
          id: matchId,
          cycle: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        },
        { autoCommit: false }
      );
      const nextCycle = cycleRes.outBinds?.cycle?.[0];
      if (nextCycle && nextCycle > 2) {
        const keepFromCycle = nextCycle - 1;
        await conn.execute(
          `DELETE FROM balls WHERE match_id = :id AND cycle_id < :keepFromCycle`,
          { id: matchId, keepFromCycle },
          { autoCommit: false }
        );
        await conn.execute(
          `DELETE FROM innings_summaries WHERE match_id = :id AND cycle_id < :keepFromCycle`,
          { id: matchId, keepFromCycle },
          { autoCommit: false }
        );
        await conn.execute(
          `DELETE FROM predictions WHERE match_id = :id AND cycle_id < :keepFromCycle`,
          { id: matchId, keepFromCycle },
          { autoCommit: false }
        );
      }
      await conn.commit();
    });
    const updated = await this.getMatchById(matchId);
    if (!updated) throw new Error(`Match not found: ${matchId}`);
    return updated;
  }

  async appendBall(
    matchId: string,
    ballInput: Omit<BallEvent, "id" | "seq" | "createdAt">
  ): Promise<BallEvent> {
    await this.ensureInitialized();
    const id = crypto.randomUUID();
    const createdAt = new Date();

    const seq = await withOracleConnection(async (conn) => {
      const seqResult = await conn.execute<{ seq: number[] }>(
        `UPDATE matches
         SET last_seq = last_seq + 1
         WHERE id = :matchId
         RETURNING last_seq INTO :seq`,
        {
          matchId,
          seq: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        },
        { autoCommit: false }
      );

      const outSeq = seqResult.outBinds?.seq?.[0];
      if (!outSeq) {
        await conn.rollback();
        throw new Error(`Match not found: ${matchId}`);
      }

      await conn.execute(
        `INSERT INTO balls (
          id, match_id, seq, cycle_id, innings, over_num, ball_in_over,
          batsman, non_striker, bowler, runs_bat, extras_type, extras_runs,
          total_runs, is_legal, is_wicket, wicket_type, dismissed_player,
          batting_team, bowling_team, commentary, created_at
        ) VALUES (
          :id, :match_id, :seq, :cycle_id, :innings, :over_num, :ball_in_over,
          :batsman, :non_striker, :bowler, :runs_bat, :extras_type, :extras_runs,
          :total_runs, :is_legal, :is_wicket, :wicket_type, :dismissed_player,
          :batting_team, :bowling_team, :commentary, :created_at
        )`,
        {
          id,
          match_id: matchId,
          seq: outSeq,
          cycle_id: ballInput.cycleId,
          innings: ballInput.innings,
          over_num: ballInput.over,
          ball_in_over: ballInput.ballInOver,
          batsman: ballInput.batsman,
          non_striker: ballInput.nonStriker,
          bowler: ballInput.bowler,
          runs_bat: ballInput.runsBat,
          extras_type: ballInput.extrasType,
          extras_runs: ballInput.extrasRuns,
          total_runs: ballInput.totalRuns,
          is_legal: ballInput.isLegal ? 1 : 0,
          is_wicket: ballInput.isWicket ? 1 : 0,
          wicket_type: ballInput.wicketType,
          dismissed_player: ballInput.dismissedPlayer,
          batting_team: ballInput.battingTeam,
          bowling_team: ballInput.bowlingTeam,
          commentary: ballInput.commentary,
          created_at: createdAt,
        },
        { autoCommit: false }
      );

      await conn.commit();
      return outSeq;
    });

    return {
      ...ballInput,
      id,
      seq,
      createdAt: createdAt.toISOString(),
    };
  }

  async getBallsSince(matchId: string, sinceSeq: number): Promise<BallEvent[]> {
    const rows = await queryRows<Record<string, unknown>>(
      `SELECT id, match_id, seq, cycle_id, innings, over_num, ball_in_over,
              batsman, non_striker, bowler, runs_bat, extras_type, extras_runs,
              total_runs, is_legal, is_wicket, wicket_type, dismissed_player,
              batting_team, bowling_team, DBMS_LOB.SUBSTR(commentary, 4000, 1) AS commentary, created_at
       FROM balls
       WHERE match_id = :matchId AND seq > :sinceSeq
       ORDER BY seq ASC`,
      { matchId, sinceSeq }
    );
    return rows.map(mapBallRow);
  }

  async getCycleBalls(matchId: string, cycleId: number): Promise<BallEvent[]> {
    const rows = await queryRows<Record<string, unknown>>(
      `SELECT id, match_id, seq, cycle_id, innings, over_num, ball_in_over,
              batsman, non_striker, bowler, runs_bat, extras_type, extras_runs,
              total_runs, is_legal, is_wicket, wicket_type, dismissed_player,
              batting_team, bowling_team, DBMS_LOB.SUBSTR(commentary, 4000, 1) AS commentary, created_at
       FROM balls
       WHERE match_id = :matchId AND cycle_id = :cycleId
       ORDER BY seq ASC`,
      { matchId, cycleId }
    );
    return rows.map(mapBallRow);
  }

  async getAllCurrentCycleBalls(): Promise<Map<string, BallEvent[]>> {
    await this.ensureInitialized();
    const rows = await queryRows<Record<string, unknown>>(
      `SELECT b.id, b.match_id, b.seq, b.cycle_id, b.innings, b.over_num, b.ball_in_over,
              b.batsman, b.non_striker, b.bowler, b.runs_bat, b.extras_type, b.extras_runs,
              b.total_runs, b.is_legal, b.is_wicket, b.wicket_type, b.dismissed_player,
              b.batting_team, b.bowling_team, DBMS_LOB.SUBSTR(b.commentary, 4000, 1) AS commentary, b.created_at
       FROM balls b
       JOIN matches m ON m.id = b.match_id AND m.current_cycle = b.cycle_id
       ORDER BY b.match_id ASC, b.seq ASC`
    );
    const grouped = new Map<string, BallEvent[]>();
    for (const row of rows) {
      const ball = mapBallRow(row);
      const list = grouped.get(ball.matchId);
      if (list) {
        list.push(ball);
      } else {
        grouped.set(ball.matchId, [ball]);
      }
    }
    return grouped;
  }

  async updateBallCommentary(
    ballId: string,
    commentary: string
  ): Promise<void> {
    await withOracleConnection(async (conn) => {
      await conn.execute(
        `UPDATE balls SET commentary = :commentary WHERE id = :id`,
        { commentary, id: ballId },
        { autoCommit: true }
      );
    });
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
    const createdAt = new Date();
    try {
      await withOracleConnection(async (conn) => {
        await conn.execute(
          `INSERT INTO predictions (
            id, match_id, cycle_id, user_id, innings, over_num, bucket, status, points_awarded, created_at
          ) VALUES (
            :id, :match_id, :cycle_id, :user_id, :innings, :over_num, :bucket, 'pending', 0, :created_at
          )`,
          {
            id: input.id,
            match_id: input.matchId,
            cycle_id: input.cycleId,
            user_id: input.userId,
            innings: input.innings,
            over_num: input.over,
            bucket: input.bucket,
            created_at: createdAt,
          },
          { autoCommit: true }
        );
      });
    } catch (err: unknown) {
      const oraErr = err as { errorNum?: number };
      if (oraErr.errorNum === 1) {
        const dupErr = new Error("Prediction already exists for this over");
        (dupErr as Error & { code: string }).code = "DUPLICATE_PREDICTION";
        throw dupErr;
      }
      throw err;
    }

    return {
      ...input,
      status: "pending",
      actualRuns: null,
      pointsAwarded: 0,
      createdAt: createdAt.toISOString(),
    };
  }

  async getUserPredictions(
    matchId: string,
    cycleId: number,
    userId: string
  ): Promise<PredictionRecord[]> {
    const rows = await queryRows<Record<string, unknown>>(
      `SELECT id, match_id, cycle_id, user_id, innings, over_num, bucket,
              status, actual_runs, points_awarded, created_at
       FROM predictions
       WHERE match_id = :matchId AND cycle_id = :cycleId AND user_id = :userId
       ORDER BY innings ASC, over_num ASC`,
      { matchId, cycleId, userId }
    );
    return rows.map((r) => ({
      id: String(r.ID),
      matchId: String(r.MATCH_ID),
      cycleId: Number(r.CYCLE_ID),
      userId: String(r.USER_ID),
      innings: Number(r.INNINGS),
      over: Number(r.OVER_NUM),
      bucket: String(r.BUCKET) as PredictionBucket,
      status: String(r.STATUS) as "pending" | "scored",
      actualRuns: r.ACTUAL_RUNS !== null ? Number(r.ACTUAL_RUNS) : null,
      pointsAwarded: Number(r.POINTS_AWARDED),
      createdAt: toIso(r.CREATED_AT),
    }));
  }

  async scorePredictionsForOver(
    matchId: string,
    cycleId: number,
    innings: number,
    over: number,
    actualRuns: number
  ): Promise<number> {
    return withOracleConnection(async (conn) => {
      const pending = await conn.execute<Record<string, unknown>>(
        `SELECT id, bucket
         FROM predictions
         WHERE match_id = :matchId AND cycle_id = :cycleId
           AND innings = :innings AND over_num = :overNum AND status = 'pending'`,
        { matchId, cycleId, innings, overNum: over },
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );
      const rows = pending.rows ?? [];
      for (const row of rows) {
        const pts = calculatePredictionPoints(
          String(row.BUCKET) as PredictionBucket,
          actualRuns
        );
        await conn.execute(
          `UPDATE predictions
           SET status = 'scored', actual_runs = :actualRuns, points_awarded = :pts
           WHERE id = :id`,
          { actualRuns, pts, id: String(row.ID) },
          { autoCommit: false }
        );
      }
      await conn.commit();
      return rows.length;
    });
  }

  async getLeaderboard(
    matchId: string,
    cycleId?: number
  ): Promise<LeaderboardEntry[]> {
    const cycleFilter = cycleId !== undefined ? "AND p.cycle_id = :cycleId" : "";
    const binds: oracledb.BindParameters =
      cycleId !== undefined ? { matchId, cycleId } : { matchId };

    const rows = await queryRows<Record<string, unknown>>(
      `SELECT u.id AS user_id,
              u.name AS name,
              SUM(p.points_awarded) AS points,
              COUNT(p.id) AS predictions_count,
              SUM(CASE WHEN p.points_awarded = 10 THEN 1 ELSE 0 END) AS exact_hits
       FROM predictions p
       JOIN users u ON u.id = p.user_id
       WHERE p.match_id = :matchId ${cycleFilter}
       GROUP BY u.id, u.name
       ORDER BY points DESC, exact_hits DESC, u.name ASC`,
      binds
    );

    return rows.map((r, idx) => ({
      rank: idx + 1,
      userId: String(r.USER_ID),
      name: String(r.NAME),
      points: Number(r.POINTS || 0),
      predictionsCount: Number(r.PREDICTIONS_COUNT || 0),
      exactHits: Number(r.EXACT_HITS || 0),
    }));
  }

  async createChatMessage(input: {
    id: string;
    matchId: string;
    userId: string;
    userName: string;
    text: string;
  }): Promise<ChatMessage> {
    const createdAt = new Date();
    await withOracleConnection(async (conn) => {
      await conn.execute(
        `INSERT INTO chat_messages (id, match_id, user_id, user_name, text, created_at)
         VALUES (:id, :match_id, :user_id, :user_name, :text, :created_at)`,
        {
          id: input.id,
          match_id: input.matchId,
          user_id: input.userId,
          user_name: input.userName,
          text: input.text,
          created_at: createdAt,
        },
        { autoCommit: true }
      );
    });
    return {
      ...input,
      createdAt: createdAt.toISOString(),
    };
  }

  async getRecentChatMessages(
    matchId: string,
    limit = 50
  ): Promise<ChatMessage[]> {
    const rows = await queryRows<Record<string, unknown>>(
      `SELECT id, match_id, user_id, user_name, text, created_at
       FROM (
         SELECT id, match_id, user_id, user_name, text, created_at
         FROM chat_messages
         WHERE match_id = :matchId
         ORDER BY created_at DESC
         FETCH FIRST :lim ROWS ONLY
       )
       ORDER BY created_at ASC`,
      { matchId, lim: limit }
    );
    return rows.map((r) => ({
      id: String(r.ID),
      matchId: String(r.MATCH_ID),
      userId: String(r.USER_ID),
      userName: String(r.USER_NAME),
      text: String(r.TEXT),
      createdAt: toIso(r.CREATED_AT),
    }));
  }

  async saveInningsSummary(summary: InningsSummary): Promise<void> {
    await withOracleConnection(async (conn) => {
      await conn.execute(
        `MERGE INTO innings_summaries t
         USING (SELECT :match_id AS match_id, :cycle_id AS cycle_id, :innings AS innings FROM DUAL) s
         ON (t.match_id = s.match_id AND t.cycle_id = s.cycle_id AND t.innings = s.innings)
         WHEN MATCHED THEN
           UPDATE SET summary_json = :summary_json
         WHEN NOT MATCHED THEN
           INSERT (id, match_id, cycle_id, innings, summary_json)
           VALUES (:id, :match_id, :cycle_id, :innings, :summary_json)`,
        {
          id: crypto.randomUUID(),
          match_id: summary.matchId,
          cycle_id: summary.cycleId,
          innings: summary.innings,
          summary_json: JSON.stringify(summary),
        },
        { autoCommit: true }
      );
    });
  }

  async getInningsSummaries(
    matchId: string,
    cycleId: number
  ): Promise<InningsSummary[]> {
    const rows = await queryRows<Record<string, unknown>>(
      `SELECT summary_json
       FROM innings_summaries
       WHERE match_id = :matchId AND cycle_id = :cycleId
       ORDER BY innings ASC`,
      { matchId, cycleId }
    );
    return rows.map((r) => JSON.parse(String(r.SUMMARY_JSON)) as InningsSummary);
  }

  async savePushSubscription(sub: {
    id: string;
    userId?: string | null;
    endpoint: string;
    p256dh: string;
    auth: string;
  }): Promise<void> {
    await withOracleConnection(async (conn) => {
      await conn.execute(
        `MERGE INTO push_subscriptions t
         USING (SELECT :endpoint AS endpoint FROM DUAL) s
         ON (t.endpoint = s.endpoint)
         WHEN MATCHED THEN
           UPDATE SET user_id = :user_id, p256dh = :p256dh, auth = :auth
         WHEN NOT MATCHED THEN
           INSERT (id, user_id, endpoint, p256dh, auth)
           VALUES (:id, :user_id, :endpoint, :p256dh, :auth)`,
        {
          id: sub.id,
          user_id: sub.userId || null,
          endpoint: sub.endpoint,
          p256dh: sub.p256dh,
          auth: sub.auth,
        },
        { autoCommit: true }
      );
    });
  }

  async deletePushSubscription(endpoint: string): Promise<void> {
    await withOracleConnection(async (conn) => {
      await conn.execute(
        `DELETE FROM push_subscriptions WHERE endpoint = :endpoint`,
        { endpoint },
        { autoCommit: true }
      );
    });
  }

  async listPushSubscriptions(): Promise<PushSubscriptionRecord[]> {
    const rows = await queryRows<Record<string, unknown>>(
      `SELECT endpoint, p256dh, auth FROM push_subscriptions`
    );
    return rows.map((r) => ({
      endpoint: String(r.ENDPOINT),
      p256dh: String(r.P256DH),
      auth: String(r.AUTH),
    }));
  }
}
