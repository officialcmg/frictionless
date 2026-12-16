import { randomBytes } from "node:crypto";
import { ccc } from "@ckb-ccc/core";
import { expect, type BrowserContext, type Page } from "@playwright/test";

/** Nothing may leave this machine: no email is sent and no live account is used. */
export const blockOutside = (context: BrowserContext) => context.route((url) => url.hostname !== "localhost", (route) => route.abort());

export const call = (page: Page, path: string, body?: unknown) =>
  page.evaluate(async ([path, body]) => {
    const response = await fetch(path as string, body === undefined ? {} : {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    });
    return { status: response.status, cache: response.headers.get("cache-control"), data: await response.json() };
  }, [path, body] as const);

/** Signs in with a throwaway key, standing in for the KeyWay wallet. */
export async function signIn(page: Page) {
  const signer = new ccc.SignerCkbPrivateKey(new ccc.ClientPublicTestnet(), randomBytes(32));
  const challenge = await call(page, "/api/auth/challenge", {});
  expect(challenge.status).toBe(200);
  const { signature, identity, signType } = await signer.signMessage(challenge.data.message);
  return call(page, "/api/auth/verify", { nonce: challenge.data.nonce, signature: { signature, identity, signType } });
}
