import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { closeOraclePool, withOracleConnection } from "../src/lib/db/oracle";
import { SCHEMA_STATEMENTS } from "../src/lib/db/schema";
import { DEFAULT_MATCHES } from "../src/lib/db/seed";

const ALREADY_EXISTS_CODES = new Set([955, 1430, 2261, 2260]);

async function migrate() {
  console.log("Running Krikbuzz Live Oracle DB migrations...");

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

    // Seed default format matches (T20 demo, ODI, Test) if missing
    for (const m of DEFAULT_MATCHES) {
      await conn.execute(
        `MERGE INTO matches t
         USING (SELECT :id AS id FROM DUAL) s
         ON (t.id = s.id)
         WHEN NOT MATCHED THEN
           INSERT (id, title, format, innings_limit, team_a, team_a_short, team_b, team_b_short, overs_limit, status, current_cycle, last_seq, venue)
           VALUES (:id, :title, :format, :innings_limit, :team_a, :team_a_short, :team_b, :team_b_short, :overs_limit, :status, :current_cycle, :last_seq, :venue)`,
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
        },
        { autoCommit: true }
      );
    }

    // Seed admin user from env
    const adminEmail = (process.env.ADMIN_EMAIL || "admin@krikbuzz.live").toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD || "AdminPass123!";
    const adminName = process.env.ADMIN_NAME || "Match Admin";
    const passwordHash = await bcrypt.hash(adminPassword, 10);
    const adminId = crypto.randomUUID();

    await conn.execute(
      `MERGE INTO users u
       USING (SELECT :email AS email FROM DUAL) s
       ON (LOWER(u.email) = LOWER(s.email))
       WHEN NOT MATCHED THEN
         INSERT (id, email, password_hash, name, role)
         VALUES (:id, :email, :password_hash, :name, 'admin')`,
      {
        id: adminId,
        email: adminEmail,
        password_hash: passwordHash,
        name: adminName,
      },
      { autoCommit: true }
    );

    console.log("Seeded 'demo' match and admin user:", adminEmail);
  });

  await closeOraclePool();
  console.log("Migration complete.");
}

migrate().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
