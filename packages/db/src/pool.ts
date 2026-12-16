import pg from "pg";

export type Pool = pg.Pool;
export type Db = Pick<pg.ClientBase, "query">;

export function createPool(connectionString: string): Pool {
  const pool = new pg.Pool({ connectionString, max: 10, connectionTimeoutMillis: 5_000 });
  // An idle client losing its connection must not crash the process.
  pool.on("error", (error) => console.error("database connection lost:", error.message));
  return pool;
}

export async function transaction<T>(pool: Pool, work: (db: Db) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query("begin");
    const result = await work(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch((e: Error) => { broken = e; });
    throw error;
  } finally {
    client.release(broken);
  }
}
