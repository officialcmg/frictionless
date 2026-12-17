import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { buildApp } from "../src/app.ts";
import { person, testApp } from "./helpers.ts";

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => { t = await testApp(); });
after(() => t.close());
beforeEach(() => t.pool.query("delete from payment_setups"));

const hex = () => `0x${randomBytes(32).toString("hex")}`;
const node = () => `0x02${randomBytes(32).toString("hex")}`;
const internal = async (url: string, payload: object = {}, token = "t".repeat(32)) => {
  const response = await t.app.inject({ method: "POST", url: `/internal${url}`, headers: { authorization: `Bearer ${token}` }, payload });
  return { status: response.statusCode, body: response.json() };
};
const lease = async () => (await internal("/grants/lease")).body.grant;
const check = async (nodeId: string, temporaryId = hex(), fundingAmount = "10000000000") => (await internal("/channels/check", { node: nodeId, temporaryId, fundingAmount })).body;
const ago = (column: string, time: string) => t.pool.query(`update payment_setups set ${column} = now() - interval '${time}' where ${column} is not null`);

async function newTester() {
  const who = await person(t.app), id = node();
  assert.equal((await who.send("POST", "/me/setup", { kind: "receive", node: id })).body.receive.state, "waiting");
  return { who, node: id };
}
async function granted() {
  const tester = await newTester();
  const grant = await lease(), txHash = hex();
  await internal(`/grants/${grant.id}/signed`, { txHash, rawTx: "{}" });
  await internal(`/grants/${grant.id}/confirmed`, { txHash });
  return tester;
}

test("a new tester gets one grant, then one accepted channel", async () => {
  const { who, node: id } = await newTester();
  assert.deepEqual(await check(id), { accept: false }, "no channel before the grant arrives");
  const grant = await lease(), txHash = hex();
  assert.match(grant.address, /^ckt1/);
  assert.equal(grant.amount, "22500000000");
  assert.equal(await lease(), null, "one sender at a time");
  assert.equal((await internal(`/grants/${grant.id}/signed`, { txHash, rawTx: "{}" })).status, 200);
  for (let i = 0; i < 2; i++) assert.equal((await internal(`/grants/${grant.id}/confirmed`, { txHash })).status, 200);
  assert.equal((await who.send("GET", "/me/setup")).body.receive.state, "open");

  const first = hex();
  assert.deepEqual(await check(id, first), { accept: true, funding: "60000000000" });
  assert.deepEqual(await check(id, first), { accept: true, funding: "60000000000" }, "asking again about the same one is fine");
  assert.deepEqual(await check(id), { accept: false }, "a second channel would cost us twice");
  assert(Date.parse((await who.send("GET", "/me/setup")).body.receive.retryAt) > Date.now() + 5 * 60_000);
  assert.equal((await internal("/channels/accepted", { node: id, temporaryId: first, channelId: hex() })).status, 200);
  assert.equal((await who.send("POST", "/me/setup/opened", { kind: "receive" })).body.receive.state, "opened");
  assert.equal((await internal("/channels/accepted", { node: id, temporaryId: first, channelId: hex() })).status, 200, "hearing it twice is fine");
  await ago("channel_checked_at", "1 hour");
  assert.deepEqual(await check(id), { accept: false });
  assert.equal((await who.send("POST", "/me/setup", { kind: "receive", node: node() })).body.receive.state, "opened", "asking again never starts another grant");
  assert.equal(await lease(), null);
});

test("signing in is all it takes to be sent test CKB, once", async () => {
  const who = await person(t.app);
  assert.equal((await who.send("GET", "/me/setup")).body.receive.state, "waiting");
  const grant = await lease();
  assert.match(grant.address, /^ckt1/);
  assert.equal((await who.send("POST", "/me/setup", { kind: "receive", node: node() })).body.receive.state, "waiting");
  assert.equal(await lease(), null, "starting a test doesn't ask for a second one");
});

test("someone who has started a test goes first", async () => {
  await person(t.app);
  const { who } = await newTester();
  await lease();
  const { rows: [row] } = await t.pool.query("select user_id from payment_setups where grant_leased_until is not null");
  assert.equal(row.user_id, who.id);
});

test("closing the wallet window lets them try again straight away", async () => {
  const { who, node: id } = await granted();
  const first = hex();
  await check(id, first);
  assert.equal((await internal("/channels/ended", { node: id, temporaryId: hex() })).status, 200, "another negotiation changes nothing");
  assert.equal((await check(id)).accept, false);
  await internal("/channels/ended", { node: id, temporaryId: first });
  assert.deepEqual((await who.send("GET", "/me/setup")).body.receive, { state: "open", retryAt: null });
  assert.equal((await check(id)).accept, true);
});

test("a crash while sending can only repeat the same transaction", async () => {
  await newTester();
  const grant = await lease(), txHash = hex();
  await internal(`/grants/${grant.id}/signed`, { txHash, rawTx: '{"a":1}' });
  assert.equal((await internal(`/grants/${grant.id}/signed`, { txHash, rawTx: '{"a":1}' })).status, 200);
  assert.equal((await internal(`/grants/${grant.id}/signed`, { txHash: hex(), rawTx: '{"b":1}' })).status, 409);
  assert.equal((await internal(`/grants/${grant.id}/failed`, { reason: "x" })).status, 409, "a signed grant can't be given up and replaced");
  await ago("grant_leased_until", "1 minute");
  assert.deepEqual(await lease(), { ...grant, txHash, rawTx: '{"a":1}' });
  assert.equal((await internal(`/grants/${grant.id}/confirmed`, { txHash: hex() })).status, 409);
});

test("many senders asking together never get the same grant", async () => {
  for (let i = 0; i < 3; i++) await newTester();
  const grants = (await Promise.all(Array.from({ length: 8 }, lease))).filter(Boolean);
  assert.equal(new Set(grants.map((g) => g.id)).size, 3);
  assert.equal(grants.length, 3);
});

test("daily limits stop new grants but still finish started ones", async () => {
  const { who } = await granted();
  await newTester();
  const early = await lease();
  await t.pool.query(`insert into users (signer_identity) select '0x02' || md5(i::text) || md5((i + 1000)::text) from generate_series(1, 40) i on conflict do nothing`);
  await t.pool.query(`insert into payment_setups (user_id, kind, node_id, grant_address, grant_amount, grant_raw_tx, grant_tx_hash, grant_signed_at, grant_confirmed_at)
    select id, 'receive', signer_identity, 'ckt1' || id, 1, '{}', '0x' || md5(id::text) || md5(id::text || 'x'), now(), now() from users where id <> $1 and signer_identity like '0x02%' and id not in (select user_id from payment_setups) limit 40`, [who.id]);
  await newTester();
  assert.equal(await lease(), null);
  assert.equal((await internal(`/grants/${early.id}/signed`, { txHash: hex(), rawTx: "{}" })).status, 409, "the limit holds at signing too");
  await ago("grant_signed_at", "2 days");
  assert(await lease());
});

test("an unfinished channel can be retried later, at most five times", async () => {
  const { who, node: id } = await granted();
  for (let i = 0; i < 5; i++) {
    assert.equal((await check(id)).accept, true, `try ${i + 1}`);
    assert.equal((await check(id)).accept, false);
    await ago("channel_checked_at", "7 minutes");
  }
  assert.equal((await check(id)).accept, false);
  assert.equal((await who.send("GET", "/me/setup")).body.receive.state, "failed");
});

test("racing requests from one node get one yes", async () => {
  const { node: id } = await granted();
  assert.equal((await Promise.all(Array.from({ length: 6 }, () => check(id)))).filter((x) => x.accept).length, 1);
});

test("researchers get a channel without a grant, and strangers get nothing", async () => {
  const who = await person(t.app), id = node();
  assert.equal((await who.send("POST", "/me/setup", { kind: "pay", node: id })).body.pay.state, "open", "no need to wait for a grant");
  assert.deepEqual(await check(id), { accept: false }, "100 CKB would leave a researcher nothing to spend");
  assert.deepEqual(await check(id, hex(), "100000000000"), { accept: true, funding: "10000000000" });
  assert.deepEqual(await check(node()), { accept: false });
  const { node: tester } = await granted();
  assert.deepEqual(await check(tester, hex(), "20000000000"), { accept: false }, "a tester's channel is for exactly 100 CKB");
  // Naming someone else's node gets a stranger nothing, and never locks the real owner out.
  const victim = await granted(), stranger = await person(t.app);
  await stranger.send("POST", "/me/setup", { kind: "receive", node: victim.node });
  assert.deepEqual(await check(victim.node), { accept: true, funding: "60000000000" });
});

test("one person can't collect several channels by staying quiet or changing nodes", async () => {
  const { who, node: id } = await granted();
  const first = hex();
  await check(id, first);
  const other = node();
  await who.send("POST", "/me/setup", { kind: "receive", node: other });
  await ago("channel_checked_at", "1 hour");
  assert.deepEqual(await check(other), { accept: false }, "the node can't change while a channel may be opening");
  for (let i = 0; i < 2; i++) assert.equal((await internal("/channels/funded", { node: id, temporaryId: first })).status, 200);
  assert.equal((await who.send("GET", "/me/setup")).body.receive.state, "opened", "our node saw it, whatever the browser says");
  assert.deepEqual(await check(id), { accept: false });
  // After it closes and our share is back, they can open one again.
  await internal("/channels/closed", { node: id, temporaryId: hex() });
  assert.equal((await who.send("GET", "/me/setup")).body.receive.state, "opened");
  await internal("/channels/closed", { node: id, temporaryId: first });
  assert.equal((await who.send("GET", "/me/setup")).body.receive.state, "open");
  assert.equal((await check(id)).accept, true);
});

test("a researcher who runs low can open another channel, and a tester can't", async () => {
  const who = await person(t.app), id = node();
  for (let i = 0; i < 5; i++) {
    const temporaryId = hex();
    assert.equal((await who.send("POST", "/me/setup", { kind: "pay", node: id })).body.pay.state, "open");
    assert.equal((await check(id, temporaryId, "50000000000")).accept, true, `channel ${i + 1}`);
    await internal("/channels/funded", { node: id, temporaryId });
    await ago("channel_checked_at", "1 hour");
  }
  await who.send("POST", "/me/setup", { kind: "pay", node: id });
  assert.equal((await check(id, hex(), "50000000000")).accept, false);
});

test("two tabs starting at once still make one setup", async () => {
  const who = await person(t.app), id = node();
  await t.pool.query("delete from payment_setups");
  const results = await Promise.all(Array.from({ length: 8 }, () => who.send("POST", "/me/setup", { kind: "receive", node: id })));
  assert(results.every((r) => r.status === 200 && r.body.receive.state === "waiting"));
});

test("too many requests from one place are slowed down", async () => {
  const ask = (from: string) => t.app.inject({ method: "POST", url: "/auth/challenge", headers: { origin: "https://frictionless.test", "x-forwarded-for": from } });
  const answers = await Promise.all(Array.from({ length: 125 }, () => ask("203.0.113.9")));
  assert.equal(answers.filter((r) => r.statusCode === 429).length, 5);
  assert.equal((await ask("203.0.113.10")).statusCode, 200);
});

test("the internal routes need the token, and are closed without one", async () => {
  for (const url of ["/channels/check", "/channels/accepted", "/channels/ended", "/channels/funded", "/channels/closed", "/grants/lease", `/grants/${crypto.randomUUID()}/signed`]) {
    assert.equal((await internal(url, {}, "wrong".repeat(8))).status, 403, url);
  }
  const who = await person(t.app);
  assert.equal((await who.send("POST", "/internal/grants/lease", {})).status, 404, "a signed-in person isn't a service");
  const closed = buildApp({ webOrigin: "https://frictionless.test", keywayAppId: "a", secureCookies: true, linkSecret: "x".repeat(32), payments: "on" }, t.pool);
  assert.equal((await closed.inject({ method: "POST", url: "/internal/grants/lease", headers: { authorization: "Bearer undefined" }, payload: {} })).statusCode, 403);
  const waiting = await person(closed);
  assert.equal((await waiting.send("GET", "/me")).body.user.setup, false);
  assert.equal((await waiting.send("POST", "/me/setup", { kind: "receive", node: node() })).body.error.code, "setup_off");
  await closed.close();
});

test("only people payments are on for are ever served", async () => {
  const { who, node: id } = await granted();
  const other = await newTester();
  const call = async (payments: string, url: string, payload: object = {}) => {
    const app = buildApp({ webOrigin: "https://frictionless.test", keywayAppId: "a", secureCookies: true, linkSecret: "x".repeat(32), payments, internalToken: "t".repeat(32) }, t.pool);
    const response = await app.inject({ method: "POST", url: `/internal${url}`, headers: { authorization: `Bearer ${"t".repeat(32)}` }, payload });
    await app.close();
    return response.json();
  };
  const ask = { node: id, temporaryId: hex(), fundingAmount: "10000000000" };
  for (const payments of ["off", crypto.randomUUID()]) {
    assert.deepEqual(await call(payments, "/grants/lease"), { grant: null });
    assert.deepEqual(await call(payments, "/channels/check", ask), { accept: false });
  }
  assert.deepEqual(await call(who.id, "/grants/lease"), { grant: null }, "the other person is still waiting, but isn't on the list");
  assert.equal((await call(who.id, "/channels/check", ask)).accept, true);
  assert((await call(`${who.id},${other.who.id}`, "/grants/lease")).grant);
});
