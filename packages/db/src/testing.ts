import { randomBytes } from "node:crypto";
import { createPool, type Pool } from "./pool.ts";

/** A new empty database on the throwaway test server. */
export async function testDatabase(): Promise<{ pool: Pool; url: string; drop: () => Promise<void> }> {
  const base = process.env.TEST_DATABASE_URL;
  if (!base) throw new Error("Run tests with `npm test` from the repository root");
  const name = `test_${randomBytes(6).toString("hex")}`;
  const admin = createPool(base);
  await admin.query(`create database ${name}`);
  const url = new URL(base);
  url.pathname = `/${name}`;
  const pool = createPool(url.href);
  return {
    pool, url: url.href,
    drop: async () => {
      await pool.end();
      await admin.query(`drop database ${name} with (force)`);
      await admin.end();
    },
  };
}
