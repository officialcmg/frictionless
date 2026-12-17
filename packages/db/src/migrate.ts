import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { transaction, type Pool } from "./pool.ts";

const directory = new URL("../migrations/", import.meta.url);
const LOCK_ID = 7_265_001;

/** True once the database has every migration this code was written for. Services that don't migrate wait for it. */
export async function isMigrated(pool: Pool): Promise<boolean> {
  const names = (await readdir(directory)).filter((name) => name.endsWith(".sql"));
  const { rows: [{ exists }] } = await pool.query("select to_regclass('schema_migrations') is not null as exists");
  if (!exists) return false;
  const { rows: [{ count }] } = await pool.query("select count(*)::int as count from schema_migrations where name = any($1)", [names]);
  return count === names.length;
}

/** Applies pending migrations in one transaction. Returns the names applied. */
export async function migrate(pool: Pool): Promise<string[]> {
  const names = (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort();
  return transaction(pool, async (db) => {
    // Two deploys starting together take turns instead of racing.
    await db.query("select pg_advisory_xact_lock($1)", [LOCK_ID]);
    await db.query(`create table if not exists schema_migrations (
      name text primary key, checksum text not null, applied_at timestamptz not null default now())`);
    const { rows } = await db.query("select name, checksum from schema_migrations");
    const applied = new Map<string, string>(rows.map((row) => [row.name, row.checksum]));
    const added: string[] = [];
    for (const name of names) {
      const sql = await readFile(new URL(name, directory), "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");
      const previous = applied.get(name);
      if (previous === checksum) continue;
      if (previous) throw new Error(`Migration ${name} was changed after it was applied. Add a new one instead.`);
      await db.query(sql);
      await db.query("insert into schema_migrations (name, checksum) values ($1, $2)", [name, checksum]);
      added.push(name);
    }
    return added;
  });
}
