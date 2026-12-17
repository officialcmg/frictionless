import { randomBytes } from "node:crypto";
import { ccc } from "@ckb-ccc/core";
import type { FastifyInstance } from "fastify";
import { migrate } from "@frictionless/db";
import { testDatabase } from "@frictionless/db/testing";
import { buildApp } from "../src/app.ts";

export const origin = "https://frictionless.test";
const client = new ccc.ClientPublicTestnet();

export async function testApp() {
  const db = await testDatabase();
  await migrate(db.pool);
  const app = buildApp({ webOrigin: origin, keywayAppId: "app_test", secureCookies: true, linkSecret: "x".repeat(32), payments: "on", internalToken: "t".repeat(32) }, db.pool);
  return { app, pool: db.pool, close: async () => { await app.close(); await db.drop(); } };
}

/** A signed-in person with their own browser cookies. */
export async function person(app: FastifyInstance) {
  const cookies: Record<string, string> = {};
  const address = randomBytes(8).toString("hex");
  const send = async (method: "GET" | "POST" | "PUT" | "DELETE", url: string, body?: object | Buffer, type?: string) => {
    const response = await app.inject({ method, url, headers: { origin, "x-forwarded-for": address, ...(type && { "content-type": type }) }, cookies, ...(body && { payload: body }) });
    for (const c of response.cookies) cookies[c.name] = c.value;
    return { status: response.statusCode, body: response.headers["content-type"]?.toString().includes("json") ? response.json() : response.rawPayload, headers: response.headers };
  };
  const challenge = (await send("POST", "/auth/challenge")).body;
  const { signature, identity, signType } = await new ccc.SignerCkbPrivateKey(client, randomBytes(32)).signMessage(challenge.message);
  const { body } = await send("POST", "/auth/verify", { nonce: challenge.nonce, signature: { signature, identity, signType: String(signType) } });
  return { id: body.user.id as string, send };
}
export type Person = Awaited<ReturnType<typeof person>>;
