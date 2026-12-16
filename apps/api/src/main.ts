import { createPool } from "@frictionless/db";
import { buildApp } from "./app.ts";
import { readConfig } from "./config.ts";

const config = readConfig(process.env);
const pool = createPool(config.databaseUrl);
const app = buildApp(config, pool, { logger: true });

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => void app.close().then(() => pool.end()));
}
await app.listen({ port: config.port, host: config.host });
