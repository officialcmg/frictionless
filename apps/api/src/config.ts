import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  /** Exact browser origin of the web app, such as https://frictionless.example */
  WEB_ORIGIN: z.url().refine((value) => new URL(value).origin === value, "must be an origin without a path"),
  KEYWAY_APP_ID: z.string().min(1),
  /** Random secret that study links are made from. Changing it breaks every link already shared. */
  LINK_SECRET: z.string().min(32),
  /** Who can pay and be paid in the app: "off", "on", or a comma-separated list of user IDs. */
  PAYMENTS: z.string().default("off").refine((value) => value === "off" || value === "on" || value.split(",").every((id) => z.uuid().safeParse(id).success),
    'must be "off", "on" or user IDs'),
  /** Shared by our own services. Without it, automatic payment setup stays off. */
  INTERNAL_TOKEN: z.string().min(32).optional(),
  PORT: z.coerce.number().int().default(4000),
  HOST: z.string().default("::"),
});

export type Config = { databaseUrl: string; webOrigin: string; keywayAppId: string; linkSecret: string; payments: string; internalToken: string | undefined; port: number; host: string; secureCookies: boolean };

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
    linkSecret: value.LINK_SECRET, payments: value.PAYMENTS, internalToken: value.INTERNAL_TOKEN,
    port: value.PORT, host: value.HOST, secureCookies: protocol === "https:",
  };
}
