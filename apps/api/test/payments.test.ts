import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";
import { bech32, bech32m } from "@scure/base";
import sharp from "sharp";
import { emptyDraft } from "@frictionless/contracts";
import { buildApp } from "../src/app.ts";
import { testnetInvoiceAmount } from "../src/invoice.ts";
import { person, testApp, type Person } from "./helpers.ts";

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => { t = await testApp(); });
after(() => t.close());

const REWARD = 30_000_000_000n;
const hash = () => `0x${randomBytes(32).toString("hex")}`;
const invoice = (prefix = `fibt${REWARD}`, codec: typeof bech32 = bech32m) => codec.encode(prefix, codec.toWords(randomBytes(180)), false);
const soon = (hours = 24) => new Date(Date.now() + hours * 3_600_000).toISOString();
const request = (changes: object = {}) => ({ invoice: invoice(), paymentHash: hash(), expiresAt: soon(), ...changes });

async function owed() {
  const [payer, tester] = [await person(t.app), await person(t.app)];
  const { id } = (await payer.send("POST", "/studies")).body;
  const image = await sharp({ create: { width: 50, height: 50, channels: 3, background: "red" } }).png().toBuffer();
  const { imageId } = (await payer.send("POST", `/studies/${id}/image`, image, "image/png")).body;
  await payer.send("PUT", `/studies/${id}/draft`, { draft: { ...emptyDraft, name: "First payment", product: "KeyWay", task: "Pay", imageId }, revision: 0 });
  await payer.send("POST", `/studies/${id}/publish`, { revision: 1 });
  const { invitePath } = (await payer.send("GET", `/studies/${id}`)).body;
  const { attemptId } = (await tester.send("POST", `${invitePath}/claim`, { newToProduct: true, agree: true })).body;
  await tester.send("PUT", `/attempts/${attemptId}/prediction`, { prediction: "x" });
  await tester.send("POST", `/attempts/${attemptId}/submit`, { outcome: "stopped", explanation: "x", pin: null, pinDescription: "x" });
  await payer.send("POST", `/studies/${id}/responses/${attemptId}/accept`);
  const { rewardId } = (await payer.send("GET", `/studies/${id}/responses/${attemptId}`)).body;
  const path = `/rewards/${rewardId}`;
  const state = async (who: Person) => (await who.send("GET", path)).body.state;
  return { payer, tester, path, state };
}

test("a reward goes from request to approved to received, in that order", async () => {
  const { payer, tester, path, state } = await owed();
  assert.equal(await state(payer), "needs_invoice");
  const r = request();
  assert.equal((await tester.send("POST", `${path}/invoice`, r)).status, 200);
  assert.equal((await tester.send("POST", `${path}/invoice`, r)).status, 200, "sending the same request again is fine");
  const view = (await payer.send("GET", path)).body;
  assert.deepEqual([view.role, view.state, view.amount, view.maxFee, view.invoice], ["payer", "ready", REWARD.toString(), "30000000", r.invoice]);
  assert.equal((await payer.send("POST", `${path}/send`, { paymentHash: r.paymentHash, fee: "30000000" })).status, 200);
  assert.equal(await state(payer), "sending");
  await payer.send("POST", `${path}/report`, { paymentHash: r.paymentHash, status: "succeeded" });
  assert.equal(await state(tester), "sent", "the researcher's word alone doesn't mark it received");
  assert.equal((await tester.send("GET", "/me/earnings")).body.received, "0");
  await tester.send("POST", `${path}/report`, { paymentHash: r.paymentHash, status: "succeeded" });
  assert.equal(await state(payer), "received");
  assert.deepEqual((await tester.send("GET", "/me/earnings")).body.received, REWARD.toString());
  for (const [who, url, body] of [[payer, "send", { paymentHash: r.paymentHash, fee: "0" }], [tester, "invoice", request()]] as const) {
    assert.equal((await who.send("POST", `${path}/${url}`, body)).body.error.code, "already_paid");
  }
  await payer.send("POST", `${path}/report`, { paymentHash: r.paymentHash, status: "failed" });
  assert.equal(await state(payer), "received", "a late failure report can't undo a receipt");
});

test("only one of many simultaneous approvals goes through", async () => {
  const { payer, tester, path } = await owed();
  const r = request();
  await tester.send("POST", `${path}/invoice`, r);
  const results = await Promise.all(Array.from({ length: 8 }, () => payer.send("POST", `${path}/send`, { paymentHash: r.paymentHash, fee: "1" })));
  assert.equal(results.filter((x) => x.status === 200).length, 1);
  assert(results.filter((x) => x.status !== 200).every((x) => x.body.error.code === "payment_started"));
});

test("while a payment is unclear, no second request or approval is possible", async () => {
  const { payer, tester, path, state } = await owed();
  const r = request();
  await tester.send("POST", `${path}/invoice`, r);
  await payer.send("POST", `${path}/send`, { paymentHash: r.paymentHash, fee: "1" });
  assert.equal((await tester.send("POST", `${path}/invoice`, request())).body.error.code, "payment_started");
  // Once the tester's wallet has cancelled the request, it can never be paid, so a new one is safe.
  await tester.send("POST", `${path}/report`, { paymentHash: r.paymentHash, status: "failed" });
  assert.equal(await state(payer), "needs_invoice");
  assert.equal((await payer.send("POST", `${path}/send`, { paymentHash: r.paymentHash, fee: "1" })).body.error.code, "changed");
  assert.equal((await tester.send("POST", `${path}/invoice`, request())).status, 200);
});

test("a new request and an approval at the same moment can't both win", async () => {
  for (let i = 0; i < 6; i++) {
    const { payer, tester, path } = await owed();
    const r = request();
    await tester.send("POST", `${path}/invoice`, r);
    const [replaced, sent] = await Promise.all([
      tester.send("POST", `${path}/invoice`, request()), payer.send("POST", `${path}/send`, { paymentHash: r.paymentHash, fee: "1" }),
    ]);
    assert.equal([replaced, sent].filter((x) => x.status === 200).length, 1);
  }
});

test("refuses wrong, altered, reused and badly timed payment requests", async () => {
  const { tester, path } = await owed(), other = await owed();
  const good = request();
  const altered = good.invoice.replace(/.$/, (c) => (c === "q" ? "p" : "q"));
  for (const bad of [
    { invoice: invoice(`fibt${REWARD + 1n}`) }, { invoice: invoice(`fibb${REWARD}`) }, { invoice: invoice(`fibd${REWARD}`) }, { invoice: invoice("fibt") },
    { invoice: altered }, { invoice: good.invoice.replace(`fibt${REWARD}`, "fibt1") }, { invoice: invoice(`fibt${REWARD}`, bech32) }, { invoice: good.invoice.toUpperCase() },
    { expiresAt: soon(-1) }, { expiresAt: soon(72) },
  ]) assert.equal((await tester.send("POST", `${path}/invoice`, request(bad))).status, 422, JSON.stringify(bad).slice(0, 80));
  assert.equal((await tester.send("POST", `${path}/invoice`, request({ paymentHash: "0x12" }))).status, 400);
  await tester.send("POST", `${path}/invoice`, good);
  assert.equal((await other.tester.send("POST", `${other.path}/invoice`, request({ paymentHash: good.paymentHash }))).body.error.code, "hash_used");
});

test("approval needs the current request, time left and an allowed fee", async () => {
  const { payer, tester, path, state } = await owed();
  const r = request();
  await tester.send("POST", `${path}/invoice`, r);
  const send = (body: object) => payer.send("POST", `${path}/send`, { paymentHash: r.paymentHash, fee: "1", ...body });
  assert.equal((await send({ fee: "30000001" })).body.error.code, "fee_too_high");
  assert.equal((await send({ paymentHash: hash() })).body.error.code, "changed");
  assert.equal((await payer.send("POST", `${path}/report`, { paymentHash: r.paymentHash, status: "succeeded" })).body.error.code, "not_started");
  await t.pool.query("alter table invoice_attempts disable trigger invoice_attempts_protected");
  await t.pool.query("update invoice_attempts set expires_at = now() where payment_hash = $1", [r.paymentHash]);
  await t.pool.query("alter table invoice_attempts enable trigger invoice_attempts_protected");
  assert.equal((await send({})).body.error.code, "changed");
  assert.equal(await state(payer), "needs_invoice");
  assert.equal((await tester.send("POST", `${path}/invoice`, request())).status, 200, "an unused request that ran out can be replaced");
});

test("each person can do only their own part, and nobody else can do anything", async () => {
  const { payer, tester, path } = await owed();
  const stranger = await person(t.app), r = request();
  assert.equal((await payer.send("POST", `${path}/invoice`, r)).status, 404);
  await tester.send("POST", `${path}/invoice`, r);
  assert.equal((await tester.send("POST", `${path}/send`, { paymentHash: r.paymentHash, fee: "1" })).status, 404);
  assert.equal((await stranger.send("GET", path)).status, 404);
  for (const [url, body] of [["invoice", r], ["send", { paymentHash: r.paymentHash, fee: "1" }], ["report", { paymentHash: r.paymentHash, status: "failed" }]] as const) {
    assert.equal((await stranger.send("POST", `${path}/${url}`, body)).status, 404);
  }
});

test("payments stay off unless switched on for that person", async () => {
  const base = { webOrigin: "https://frictionless.test", keywayAppId: "app_test", secureCookies: true, linkSecret: "x".repeat(32) };
  const off = buildApp({ ...base, payments: "off" }, t.pool);
  const someone = await person(off);
  assert.equal((await someone.send("GET", "/me")).body.user.payments, false);
  assert.equal((await someone.send("GET", `/rewards/${crypto.randomUUID()}`)).body.error.code, "payments_off");
  await off.close();
  const listed = buildApp({ ...base, payments: `${crypto.randomUUID()},${someone.id}` }, t.pool);
  assert.equal((await person(listed)).id === someone.id, false);
  const other = await person(listed);
  assert.equal((await other.send("GET", `/rewards/${crypto.randomUUID()}`)).body.error.code, "payments_off");
  await listed.close();
});

test("reads the amount only from an intact testnet invoice", () => {
  assert.equal(testnetInvoiceAmount(invoice("fibt1")), 1n);
  assert.equal(testnetInvoiceAmount(invoice("fibt0123")), undefined);
  assert.equal(testnetInvoiceAmount("fibt1"), undefined);
});
