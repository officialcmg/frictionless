import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  /** Exact browser origin of the web app, such as https://frictionless.example */
  WEB_ORIGIN: z.url().refine((value) => new URL(value).origin === value, "must be an origin without a path"),
  KEYWAY_APP_ID: z.string().min(1),
  /** Random secret that study links are made from. Changing it breaks every link already shared. */
  LINK_SECRET: z.string().min(32),
  PORT: z.coerce.number().int().default(4000),
  HOST: z.string().default("::"),
});

export type Config = { databaseUrl: string; webOrigin: string; keywayAppId: string; linkSecret: string; port: number; host: string; secureCookies: boolean };

export function readConfig(env: NodeJS.ProcessEnv): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) throw new Error(`Invalid environment:\n${z.prettifyError(parsed.error)}`);
  const value = parsed.data;
  const { protocol, hostname } = new URL(value.WEB_ORIGIN);
  if (protocol !== "https:" && hostname !== "localhost" && hostname !== "127.0.0.1") {
    throw new Error("WEB_ORIGIN must use https outside local development");
  }
  return {
    databaseUrl: value.DATABASE_URL, webOrigin: value.WEB_ORIGIN, keywayAppId: value.KEYWAY_APP_ID,
    linkSecret: value.LINK_SECRET,
    port: value.PORT, host: value.HOST, secureCookies: protocol === "https:",
  };
}
