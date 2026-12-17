import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";
import { bech32, bech32m } from "@scure/base";
import sharp from "sharp";
import { emptyDraft } from "@frictionless/contracts";
import { buildApp } from "../src/app.ts";
import { startGrant } from "../src/setup.ts";
import { testnetInvoiceAmount } from "../src/invoice.ts";
import { person, testApp, type Person } from "./helpers.ts";

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => { t = await testApp(); });
after(() => t.close());

const REWARD = 30_000_000_000n;
const hash = () => `0x${randomBytes(32).toString("hex")}`;
const invoice = (prefix = `fibt${REWARD}`, codec: typeof bech32 = bech32m) => codec.encode(prefix, codec.toWords(randomBytes(180)), false);
const soon = (hours = 24) => new Date(Date.now() + hours * 3_600_000).toISOString();
const via = `0x02${"ab".repeat(32)}`;
const request = (changes: object = {}) => ({ invoice: invoice(), paymentHash: hash(), expiresAt: soon(), viaNode: via, ...changes });

async function owed(before?: (tester: Person, attempt: string) => Promise<void>) {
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
  await before?.(tester, `/attempts/${attemptId}`);
  await payer.send("POST", `/studies/${id}/responses/${attemptId}/accept`);
  const { rewardId } = (await payer.send("GET", `/studies/${id}/responses/${attemptId}`)).body;
  const path = `/rewards/${rewardId}`;
  const state = async (who: Person) => (await who.send("GET", path)).body.state;
  return { payer, tester, path, state, attempt: `/attempts/${attemptId}`, review: `/studies/${id}/responses/${attemptId}`, study: `/studies/${id}` };
}

test("a reward goes from request to approved to received, in that order", async () => {
  const { payer, tester, path, state } = await owed();
  assert.equal(await state(payer), "needs_invoice");
  const r = request();
  assert.equal((await tester.send("POST", `${path}/invoice`, r)).status, 200);
  assert.equal((await tester.send("POST", `${path}/invoice`, r)).status, 200, "sending the same request again is fine");
  const view = (await payer.send("GET", path)).body;
  assert.deepEqual([view.role, view.state, view.amount, view.maxFee, view.invoice], ["payer", "ready", REWARD.toString(), "30000000", r.invoice]);
  assert.equal(view.viaNode, via);
  assert.equal((await tester.send("GET", path)).body.viaNode, null);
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
  // A tester can't undo a payment that may have been sent. That would let them be paid twice.
  await tester.send("POST", `${path}/report`, { paymentHash: r.paymentHash, status: "failed" });
  assert.deepEqual([await state(payer), (await payer.send("GET", path)).body.missing], ["sending", true]);
  assert.equal((await tester.send("POST", `${path}/invoice`, request())).body.error.code, "payment_started");
  // The researcher's own wallet says it never left, so a new request is safe.
  await payer.send("POST", `${path}/report`, { paymentHash: r.paymentHash, status: "failed" });
  assert.equal(await state(payer), "needs_invoice");
  assert.equal((await payer.send("POST", `${path}/send`, { paymentHash: r.paymentHash, fee: "1" })).body.error.code, "changed");
  assert.equal((await tester.send("POST", `${path}/invoice`, request())).status, 200);
});

test("a tester who denies a payment that went through isn't paid again", async () => {
  const { payer, tester, path, state } = await owed();
  const r = request(), say = (who: Person, status: string) => who.send("POST", `${path}/report`, { paymentHash: r.paymentHash, status });
  await tester.send("POST", `${path}/invoice`, r);
  await payer.send("POST", `${path}/send`, { paymentHash: r.paymentHash, fee: "1" });
  await say(payer, "succeeded");
  await say(tester, "failed");
  assert.equal(await state(payer), "sent");
  await say(payer, "failed");
  assert.equal(await state(payer), "sent", "not even by changing their mind after it was seen to go through");
  assert.equal((await tester.send("POST", `${path}/invoice`, request())).body.error.code, "payment_started");
  assert.equal((await payer.send("POST", `${path}/send`, { paymentHash: r.paymentHash, fee: "1" })).body.error.code, "payment_started");
  await say(tester, "succeeded");
  assert.equal(await state(payer), "received");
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
    { expiresAt: soon(-1) }, { expiresAt: soon(24 * 9) },
  ]) assert.equal((await tester.send("POST", `${path}/invoice`, request(bad))).status, 422, JSON.stringify(bad).slice(0, 80));
  assert.equal((await tester.send("POST", `${path}/invoice`, request({ paymentHash: "0x12" }))).status, 400);
  for (const viaNode of ["x", via.slice(2), `0x04${"ab".repeat(32)}`, { node: via }]) {
    assert.equal((await tester.send("POST", `${path}/invoice`, request({ viaNode }))).status, 400);
  }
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

test("a tester can replace a request nobody has started paying", async () => {
  const { payer, tester, path, state } = await owed();
  const old = request({ viaNode: null });
  await tester.send("POST", `${path}/invoice`, old);
  assert.equal((await payer.send("GET", path)).body.viaNode, null);
  await tester.send("POST", `${path}/report`, { paymentHash: old.paymentHash, status: "failed" });
  assert.equal(await state(payer), "needs_invoice");
  await tester.send("POST", `${path}/invoice`, request());
  assert.equal((await payer.send("GET", path)).body.viaNode, via);
  assert.equal((await payer.send("POST", `${path}/send`, { paymentHash: old.paymentHash, fee: "1" })).body.error.code, "changed");
});

test("reads the amount only from an intact testnet invoice", () => {
  assert.equal(testnetInvoiceAmount(invoice("fibt1")), 1n);
  assert.equal(testnetInvoiceAmount(invoice("fibt0123")), undefined);
  assert.equal(testnetInvoiceAmount("fibt1"), undefined);
});

async function paid() {
  const o = await owed(), r = request();
  await o.tester.send("POST", `${o.path}/invoice`, r);
  await o.payer.send("POST", `${o.path}/send`, { paymentHash: r.paymentHash, fee: "1" });
  await o.tester.send("POST", `${o.path}/report`, { paymentHash: r.paymentHash, status: "succeeded" });
  return o;
}

test("a follow-up is a separate, optional reward that starts only after the first is received", async () => {
  const waiting = await owed();
  const ask = (o: { payer: Person; review: string }) => o.payer.send("POST", `${o.review}/follow-up`, { question: "Which words made it sound like a fee?" });
  assert.equal((await ask(waiting)).body.error.code, "not_paid");

  const o = await paid();
  assert.equal((await o.tester.send("POST", `${o.review}/follow-up`, { question: "x" })).status, 404);
  assert.deepEqual((await Promise.all([ask(o), ask(o), ask(o)])).filter((x) => x.status === 200).length, 1);
  assert.equal((await o.tester.send("GET", "/me/earnings")).body.questions[0].amount, "10000000000");
  assert.equal((await o.payer.send("POST", `${o.review}/follow-up/accept`)).body.error.code, "no_reply");
  assert.equal((await o.payer.send("POST", `${o.attempt}/follow-up`, { reply: "x" })).status, 409, "only the tester can answer");
  assert.equal((await o.tester.send("POST", `${o.attempt}/follow-up`, { reply: "Channel funding." })).status, 200);
  assert.equal((await o.tester.send("POST", `${o.attempt}/follow-up`, { reply: "Again" })).status, 409);
  await Promise.all([1, 2, 3].map(() => o.payer.send("POST", `${o.review}/follow-up/accept`)));
  const { followUp, rewardState } = (await o.payer.send("GET", o.review)).body;
  assert.deepEqual([followUp.state, followUp.rewardState, rewardState], ["replied", "owed", "received"]);
  const path = `/rewards/${followUp.rewardId}`, r = request({ invoice: invoice("fibt10000000000") });
  assert.equal((await o.tester.send("POST", `${path}/invoice`, r)).status, 200);
  assert.equal((await o.payer.send("GET", path)).body.amount, "10000000000");
  const earnings = (await o.tester.send("GET", "/me/earnings")).body;
  assert.deepEqual([earnings.received, earnings.owed, earnings.rewards.length], [REWARD.toString(), "10000000000", 2]);
  const spending = async () => { const { paid, needsApproval, studies: [study] } = (await o.payer.send("GET", "/me/spending")).body; return [paid, needsApproval, study.paidCount, study.awaiting, study.paid]; };
  assert.deepEqual(await spending(), [REWARD.toString(), "10000000000", 1, 1, REWARD.toString()]);
  await o.payer.send("POST", `${path}/send`, { paymentHash: r.paymentHash, fee: "1" });
  await o.tester.send("POST", `${path}/report`, { paymentHash: r.paymentHash, status: "succeeded" });
  assert.deepEqual(await spending(), ["40000000000", "0", 2, 0, "40000000000"]);
  // Both clearly have working accounts, so signing in again never sends them starter test CKB.
  for (const who of [o.payer, o.tester]) {
    const { rows: [{ identity }] } = await t.pool.query("delete from payment_setups where user_id = $1 returning (select signer_identity from users where id = $1) as identity", [who.id]);
    await startGrant(t.pool, who.id, identity);
    assert.equal((await who.send("GET", "/me/setup")).body.receive.state, "none");
  }
  assert.deepEqual((await o.payer.send("GET", `${o.study}/responses`)).body[0].extra, { amount: "10000000000", state: "received" });
});

test("saying no to a follow-up leaves the first reward alone", async () => {
  const o = await paid();
  await o.payer.send("POST", `${o.review}/follow-up`, { question: "One more?" });
  assert.equal((await o.tester.send("POST", `${o.attempt}/follow-up`, { decline: true })).status, 200);
  assert.equal((await o.payer.send("POST", `${o.review}/follow-up/accept`)).body.error.code, "no_reply");
  assert.equal((await o.tester.send("GET", "/me/earnings")).body.received, REWARD.toString());
});

test("a shared report shows totals only, and stops when turned off", async () => {
  const o = await paid();
  await o.tester.send("PUT", "/me/name", { name: "Secret Maya" });
  const { id } = (await o.payer.send("GET", o.study)).body;
  await o.payer.send("POST", `${o.study}/findings`, { title: "stopped at funding", suggestion: "Show the fee", attemptIds: [o.attempt.split("/")[2]] });
  assert.equal((await o.tester.send("POST", `${o.study}/share`)).status, 404);
  const { reportPath } = (await o.payer.send("POST", `${o.study}/share`)).body;
  assert.equal((await o.payer.send("POST", `${o.study}/share`)).body.reportPath, reportPath);
  const open = () => t.app.inject({ method: "GET", url: reportPath });
  const report = (await open()).json();
  assert.deepEqual(Object.keys(report).sort(), ["findings", "finished", "product", "stopped", "studyName", "submitted"]);
  assert.deepEqual(report.findings, [{ title: "stopped at funding", suggestion: "Show the fee", count: 1 }]);
  assert(![id, "Secret", o.tester.id, REWARD.toString()].some((x) => JSON.stringify(report).includes(x)));
  assert.equal((await t.app.inject({ method: "GET", url: `/r/${id}` })).statusCode, 404);
  await o.payer.send("DELETE", `${o.study}/share`);
  assert.equal((await open()).statusCode, 404);
  assert.notEqual((await o.payer.send("POST", `${o.study}/share`)).body.reportPath, reportPath);
});

const internal = async (url: string, payload: object = {}) => {
  const response = await t.app.inject({ method: "POST", url: `/internal${url}`, headers: { authorization: `Bearer ${"t".repeat(32)}` }, payload });
  return { status: response.statusCode, body: response.json() };
};

test("a request made when the work is sent in is ready the moment it's accepted", async () => {
  const r = request();
  const o = await owed(async (tester, attempt) => {
    const ask = (body: object, who = tester) => who.send("POST", `${attempt}/payment-request`, { kind: "attempt", ...body });
    assert.equal((await tester.send("GET", attempt)).body.prepared.attempt, false);
    assert.equal((await ask(request({ invoice: invoice(`fibt${REWARD + 1n}`) }))).body.error.code, "wrong_invoice");
    assert.equal((await ask(request(), await person(t.app))).status, 404);
    assert.equal((await ask({ ...request(), kind: "follow_up" })).status, 404, "there's no follow-up yet");
    assert.equal((await ask(request())).status, 200);
    assert.equal((await ask(r)).status, 200, "a newer one replaces it");
    assert.equal((await ask(r)).body.error.code, "hash_used");
    assert.equal((await tester.send("GET", attempt)).body.prepared.attempt, true);
  });
  const view = (await o.payer.send("GET", o.path)).body;
  assert.deepEqual([view.state, view.invoice, view.paymentHash, view.viaNode, view.maxFee], ["ready", r.invoice, r.paymentHash, via, "30000000"]);
  assert.equal((await o.tester.send("POST", `${o.attempt}/payment-request`, { kind: "attempt", ...request() })).body.error.code, "accepted");
});

test("a prepared request that's nearly out of time isn't used", async () => {
  const o = await owed(async (tester, attempt) => { await tester.send("POST", `${attempt}/payment-request`, { kind: "attempt", ...request({ expiresAt: soon(0.1) }) }); });
  assert.equal(await o.state(o.payer), "needs_invoice");
});

test("our payment node can confirm a payment that was sent, and nothing else", async () => {
  const { payer, tester, path, state } = await owed();
  const r = request(), settled = (paymentHash = r.paymentHash) => internal("/payments/settled", { paymentHash });
  await tester.send("POST", `${path}/invoice`, r);
  assert.equal((await settled()).status, 409, "nobody has approved it");
  assert(!(await internal("/payments/pending")).body.hashes.includes(r.paymentHash));
  await payer.send("POST", `${path}/send`, { paymentHash: r.paymentHash, fee: "1" });
  assert((await internal("/payments/pending")).body.hashes.includes(r.paymentHash));
  assert.deepEqual((await Promise.all(Array.from({ length: 5 }, () => settled()))).map((x) => x.status), [200, 200, 200, 200, 200]);
  assert.equal(await state(payer), "received");
  assert(!(await internal("/payments/pending")).body.hashes.includes(r.paymentHash));
  assert.equal((await tester.send("POST", `${path}/report`, { paymentHash: r.paymentHash, status: "succeeded" })).status, 200, "the tester's wallet agreeing later is fine");
  assert.equal((await settled(hash())).status, 404);
  for (const url of ["/internal/payments/pending", "/internal/payments/settled"]) assert.equal((await payer.send("POST", url, { paymentHash: r.paymentHash })).status, 404, "never a signed-in person");
});
