import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import type {
  BallEvent,
  ChatMessage,
  MatchInfo,
  PredictionRecord,
} from "../src/lib/cricket/types";
import type { StoredUser } from "../src/lib/db/repository";
import { closeOraclePool, withOracleConnection } from "../src/lib/db/oracle";
import { SCHEMA_STATEMENTS } from "../src/lib/db/schema";
import { DEFAULT_MATCHES } from "../src/lib/db/seed";

const ALREADY_EXISTS_CODES = new Set([955, 1430, 2261, 2260]);

function readLocalJson<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, "utf8");
    if (!raw.trim()) return fallback;
    return JSON.parse(raw) as T;
  } catch (err) {
    console.warn(`Could not parse ${path.basename(filePath)}:`, (err as Error).message);
    return fallback;
  }
}

async function migrate() {
  const dataDir = path.resolve(
    process.cwd(),
    process.env.DATA_DIR?.trim() || "data"
  );
  console.log("Running Krikbuzz Live Oracle DB migrations...");
  console.log("Reading local JSON files from:", dataDir);

  await withOracleConnection(async (conn) => {
    const ping = await conn.execute<{ OK: number }>("SELECT 1 AS OK FROM DUAL");
    console.log("Oracle connection OK:", ping.rows?.[0]);

    for (const stmt of SCHEMA_STATEMENTS) {
      try {
        await conn.execute(stmt);
        const firstLine = stmt.split("\n")[0].trim();
        console.log("Executed:", firstLine);
      } catch (err: unknown) {
        const oraErr = err as { errorNum?: number; message?: string };
        if (oraErr.errorNum && ALREADY_EXISTS_CODES.has(oraErr.errorNum)) {
          continue;
        }
        throw err;
      }
    }

    // 1. Seed & sync matches from /data/matches.json + DEFAULT_MATCHES
    const localMatches = readLocalJson<MatchInfo[]>(
      path.join(dataDir, "matches.json"),
      []
    );
    const mergedMatches = new Map<string, MatchInfo>();
    for (const m of DEFAULT_MATCHES) mergedMatches.set(m.id, m);
    for (const m of localMatches) mergedMatches.set(m.id, m);

    for (const m of mergedMatches.values()) {
      await conn.execute(
        `MERGE INTO matches t
         USING (SELECT :id AS id FROM DUAL) s
         ON (t.id = s.id)
         WHEN MATCHED THEN
           UPDATE SET title = :title,
                      format = :format,
                      innings_limit = :innings_limit,
                      overs_limit = :overs_limit,
                      status = :status,
                      current_cycle = GREATEST(t.current_cycle, :current_cycle),
                      last_seq = GREATEST(t.last_seq, :last_seq),
                      venue = :venue,
                      scheduled_at = :scheduled_at
         WHEN NOT MATCHED THEN
           INSERT (id, title, format, innings_limit, team_a, team_a_short, team_b, team_b_short, overs_limit, status, current_cycle, last_seq, venue, scheduled_at)
           VALUES (:id, :title, :format, :innings_limit, :team_a, :team_a_short, :team_b, :team_b_short, :overs_limit, :status, :current_cycle, :last_seq, :venue, :scheduled_at)`,
        {
          id: m.id,
          title: m.title,
          format: m.format || "T20",
          innings_limit: m.inningsLimit ?? (m.format === "TEST" ? 4 : 2),
          team_a: m.teamA,
          team_a_short: m.teamAShort,
          team_b: m.teamB,
          team_b_short: m.teamBShort,
          overs_limit: m.oversLimit,
          status: m.status,
          current_cycle: m.currentCycle ?? 1,
          last_seq: m.lastSeq ?? 0,
          venue: m.venue ?? null,
          scheduled_at: m.scheduledAt ?? null,
        },
        { autoCommit: false }
      );
    }
    await conn.commit();
    console.log(`Migrated ${mergedMatches.size} matches.`);

    // 2. Migrate users from /data/users.json + ensure env admin exists
    const localUsers = readLocalJson<StoredUser[]>(
      path.join(dataDir, "users.json"),
      []
    );
    for (const u of localUsers) {
      await conn.execute(
        `MERGE INTO users t
         USING (SELECT :email AS email FROM DUAL) s
         ON (LOWER(t.email) = LOWER(s.email))
         WHEN NOT MATCHED THEN
           INSERT (id, email, password_hash, name, role, created_at)
           VALUES (:id, :email, :password_hash, :name, :role, :created_at)`,
        {
          id: u.id,
          email: u.email.trim().toLowerCase(),
          password_hash: u.passwordHash,
          name: u.name,
          role: u.role === "admin" ? "admin" : "fan",
          created_at: u.createdAt ? new Date(u.createdAt) : new Date(),
        },
        { autoCommit: false }
      );
    }

    const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD?.trim();
    if (adminEmail && adminPassword) {
      const adminName = process.env.ADMIN_NAME?.trim() || "Match Admin";
      const passwordHash = await bcrypt.hash(adminPassword, 10);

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
          name: adminName,
        },
        { autoCommit: false }
      );
    }
    await conn.commit();
    console.log(`Migrated ${localUsers.length} user(s) from users.json.`);

    // 3. Migrate balls from /data/balls.json (and ensure pretty 2-space formatting on disk)
    const ballsPath = path.join(dataDir, "balls.json");
    const localBalls = readLocalJson<BallEvent[]>(ballsPath, []);
    if (fs.existsSync(ballsPath) && localBalls.length > 0) {
      const formatted = JSON.stringify(localBalls, null, 2) + "\n";
      const existingRaw = fs.readFileSync(ballsPath, "utf8");
      if (existingRaw !== formatted) {
        fs.writeFileSync(ballsPath, formatted, "utf8");
        console.log("Formatted data/balls.json with 2-space indentation.");
      }
    }

    let ballsImported = 0;
    for (let i = 0; i < localBalls.length; i++) {
      const b = localBalls[i];
      if (!mergedMatches.has(b.matchId)) continue;
      await conn.execute(
        `MERGE INTO balls t
         USING (SELECT :match_id AS match_id, :seq AS seq FROM DUAL) s
         ON (t.match_id = s.match_id AND t.seq = s.seq)
         WHEN NOT MATCHED THEN
           INSERT (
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
          id: b.id || crypto.randomUUID(),
          match_id: b.matchId,
          seq: b.seq,
          cycle_id: b.cycleId,
          innings: b.innings,
          over_num: b.over,
          ball_in_over: b.ballInOver,
          batsman: b.batsman,
          non_striker: b.nonStriker,
          bowler: b.bowler,
          runs_bat: b.runsBat,
          extras_type: b.extrasType,
          extras_runs: b.extrasRuns,
          total_runs: b.totalRuns,
          is_legal: b.isLegal ? 1 : 0,
          is_wicket: b.isWicket ? 1 : 0,
          wicket_type: b.wicketType ?? null,
          dismissed_player: b.dismissedPlayer ?? null,
          batting_team: b.battingTeam,
          bowling_team: b.bowlingTeam,
          commentary: b.commentary ?? null,
          created_at: b.createdAt ? new Date(b.createdAt) : new Date(),
        },
        { autoCommit: false }
      );
      ballsImported++;
      if (ballsImported % 100 === 0) {
        await conn.commit();
      }
    }
    await conn.commit();
    console.log(`Migrated ${ballsImported} ball(s) from balls.json.`);

    // 4. Migrate predictions from /data/predictions.json
    const localPreds = readLocalJson<PredictionRecord[]>(
      path.join(dataDir, "predictions.json"),
      []
    );
    let predsImported = 0;
    for (const p of localPreds) {
      if (!mergedMatches.has(p.matchId)) continue;
      await conn.execute(
        `MERGE INTO predictions t
         USING (SELECT :match_id AS match_id, :cycle_id AS cycle_id, :user_id AS user_id, :innings AS innings, :over_num AS over_num FROM DUAL) s
         ON (t.match_id = s.match_id AND t.cycle_id = s.cycle_id AND t.user_id = s.user_id AND t.innings = s.innings AND t.over_num = s.over_num)
         WHEN NOT MATCHED THEN
           INSERT (id, match_id, cycle_id, user_id, innings, over_num, bucket, status, actual_runs, points_awarded, created_at)
           VALUES (:id, :match_id, :cycle_id, :user_id, :innings, :over_num, :bucket, :status, :actual_runs, :points_awarded, :created_at)`,
        {
          id: p.id || crypto.randomUUID(),
          match_id: p.matchId,
          cycle_id: p.cycleId,
          user_id: p.userId,
          innings: p.innings,
          over_num: p.over,
          bucket: p.bucket,
          status: p.status,
          actual_runs: p.actualRuns ?? null,
          points_awarded: p.pointsAwarded ?? 0,
          created_at: p.createdAt ? new Date(p.createdAt) : new Date(),
        },
        { autoCommit: false }
      );
      predsImported++;
    }
    await conn.commit();
    console.log(`Migrated ${predsImported} prediction(s) from predictions.json.`);

    // 5. Migrate chat messages from /data/chat.json
    const localChat = readLocalJson<ChatMessage[]>(
      path.join(dataDir, "chat.json"),
      []
    );
    let chatImported = 0;
    for (const c of localChat) {
      if (!mergedMatches.has(c.matchId)) continue;
      await conn.execute(
        `MERGE INTO chat_messages t
         USING (SELECT :id AS id FROM DUAL) s
         ON (t.id = s.id)
         WHEN NOT MATCHED THEN
           INSERT (id, match_id, user_id, user_name, text, created_at)
           VALUES (:id, :match_id, :user_id, :user_name, :text, :created_at)`,
        {
          id: c.id || crypto.randomUUID(),
          match_id: c.matchId,
          user_id: c.userId,
          user_name: c.userName,
          text: c.text,
          created_at: c.createdAt ? new Date(c.createdAt) : new Date(),
        },
        { autoCommit: false }
      );
      chatImported++;
    }
    await conn.commit();
    console.log(`Migrated ${chatImported} chat message(s) from chat.json.`);
  });

  await closeOraclePool();
  console.log("Migration complete.");
}

migrate().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
