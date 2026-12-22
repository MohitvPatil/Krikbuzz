import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { closeOraclePool, withOracleConnection } from "../src/lib/db/oracle";
import { SCHEMA_STATEMENTS } from "../src/lib/db/schema";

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

    // Seed demo match if missing
    await conn.execute(
      `MERGE INTO matches m
       USING (SELECT 'demo' AS id FROM DUAL) s
       ON (m.id = s.id)
       WHEN NOT MATCHED THEN
         INSERT (id, title, team_a, team_a_short, team_b, team_b_short, overs_limit, status, current_cycle, last_seq, venue)
         VALUES ('demo', 'India vs Australia — T20 Live Demo', 'India', 'IND', 'Australia', 'AUS', 5, 'live', 1, 0, 'Wankhede Stadium, Mumbai')`,
      {},
      { autoCommit: true }
    );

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
