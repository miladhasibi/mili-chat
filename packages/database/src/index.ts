import { drizzle } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import { Pool } from "pg";

export function connect(host: string, password: string) {
  const pool = new Pool({
    host,
    password,
    user: "mili",
    database: "mili",
    connectionTimeoutMillis: 5000,
  });
  pool.on("error", (error) => console.error("Idle database connection closed", error.name));
  return drizzle(pool);
}

export type Database = ReturnType<typeof connect>;
const migrations: string[] = ["CREATE EXTENSION IF NOT EXISTS pg_trgm"];

export async function migrate(db: Database) {
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(190305)`);
    await tx.execute(
      sql`CREATE TABLE IF NOT EXISTS migrations (id integer primary key, applied_at timestamptz not null default now())`,
    );
    const done = await tx.execute<{ id: number }>(sql`select id from migrations`);
    const applied = new Set(done.rows.map((r) => r.id));
    /* oxlint-disable no-await-in-loop -- Schema changes must run in order inside this transaction. */
    for (const [id, statement] of migrations.entries()) {
      if (!applied.has(id)) {
        await tx.execute(sql.raw(statement));
        await tx.execute(sql`insert into migrations(id) values (${id})`);
      }
    }
  });
}
