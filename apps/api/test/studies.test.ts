import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import sharp from "sharp";
import { budget, emptyDraft, isSafeTarget, type StudyDraft } from "@frictionless/contracts";
import { person, testApp, type Person } from "./helpers.ts";

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => { t = await testApp(); });
after(() => t.close());

const user = () => person(t.app);
const CKB = 100_000_000n;
const secretText = "SECRET-GPS-COMMENT";
const screenshot = () => sharp({ create: { width: 400, height: 600, channels: 3, background: "#1d42f4" } })
  .withExif({ IFD0: { ImageDescription: secretText } }).jpeg().toBuffer();
const complete = { name: "First payment", product: "CKB Keyway", targetUrl: "https://ckbkeyway.dev/app", task: "Try to pay.", learningGoal: "PRIVATE-GOAL" };

async function draftStudy(owner: Person, changes: Partial<StudyDraft> = {}) {
  const { id } = (await owner.send("POST", "/studies")).body;
  const image = await owner.send("POST", `/studies/${id}/image`, await screenshot(), "image/jpeg");
  assert.equal(image.status, 201, JSON.stringify(image.body));
  const draft = { ...emptyDraft, ...complete, imageId: image.body.imageId, ...changes };
  const saved = await owner.send("PUT", `/studies/${id}/draft`, { draft, revision: 0 });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  return { id: id as string, imageId: image.body.imageId as string, draft, revision: saved.body.revision as number };
}
async function published(owner: Person, changes: Partial<StudyDraft> = {}) {
  const draft = await draftStudy(owner, changes);
  assert.equal((await owner.send("POST", `/studies/${draft.id}/publish`, { revision: draft.revision })).status, 200);
  return { ...draft, invite: (await owner.send("GET", `/studies/${draft.id}`)).body.invitePath as string };
}
const agree = { newToProduct: true, agree: true };
const claim = async (tester: Person, invite: string) => (await tester.send("POST", `${invite}/claim`, agree)).body.attemptId as string;
const evidence = { outcome: "stopped", explanation: "I stopped before confirming.", pin: { x: 0.64, y: 0.2 }, pinDescription: "The amount" };
async function attempted(invite: string, changes: object = {}) {
  const tester = await user();
  const id = await claim(tester, invite);
  assert.equal((await tester.send("PUT", `/attempts/${id}/prediction`, { prediction: "It is a fee" })).status, 200);
  assert.equal((await tester.send("POST", `/attempts/${id}/submit`, { ...evidence, ...changes })).status, 200);
  return { tester, id };
}

test("the whole flow: create, publish, take part, review and report", async () => {
  const owner = await user();
  const s = await published(owner);
  const study = (await owner.send("GET", `/studies/${s.id}`)).body;
  assert.equal(study.status, "open");
  assert.equal(study.maxSpend, (BigInt(budget(s.draft).total) * CKB).toString());

  const tester = await user();
  const invitation = (await tester.send("GET", s.invite)).body;
  assert.equal(invitation.reward, (300n * CKB).toString());
  assert.equal(invitation.targetHost, "ckbkeyway.dev");
  assert(!JSON.stringify(invitation).includes("PRIVATE-GOAL"), "the private goal must not reach testers");

  const id = await claim(tester, s.invite);
  assert.equal((await tester.send("GET", `/attempts/${id}`)).body.targetUrl, null, "the product stays closed until the prediction is saved");
  await tester.send("PUT", `/attempts/${id}/prediction`, { prediction: "It is a fee" });
  assert.equal((await tester.send("GET", `/attempts/${id}`)).body.targetUrl, "https://ckbkeyway.dev/app");
  assert.equal((await tester.send("PUT", `/attempts/${id}/prediction`, { prediction: "Something else" })).status, 409);
  await tester.send("POST", `/attempts/${id}/submit`, evidence);
  assert.equal((await tester.send("POST", `/attempts/${id}/submit`, evidence)).status, 409);
  assert.equal((await tester.send("GET", "/me/earnings")).body.inReview, (300n * CKB).toString());

  await attempted(s.invite, { outcome: "finished", pin: null });
  const responses = (await owner.send("GET", `/studies/${s.id}/responses`)).body;
  assert.deepEqual(responses.map((r: { number: number; outcome: string }) => [r.number, r.outcome]), [[1, "stopped"], [2, "finished"]]);
  const detail = (await owner.send("GET", `/studies/${s.id}/responses/${id}`)).body;
  assert.deepEqual([detail.prediction, detail.pin], ["It is a fee", evidence.pin]);
  assert(!JSON.stringify([responses, detail]).includes(tester.id), "researchers must not see account IDs");

  await owner.send("POST", `/studies/${s.id}/findings`, { title: "mistook funding for a fee", suggestion: "Show the fee", attemptIds: [id] });
  const report = (await owner.send("GET", `/studies/${s.id}/report`)).body;
  assert.deepEqual([report.submitted, report.finished, report.stopped, report.findings[0].attempts.length], [2, 1, 1, 1]);

  // Accepting twice creates one reward, for the published amount.
  await Promise.all([1, 2, 3].map(() => owner.send("POST", `/studies/${s.id}/responses/${id}/accept`)));
  const { rows } = await t.pool.query("select amount::text, recipient_id from rewards where attempt_id = $1", [id]);
  assert.deepEqual(rows, [{ amount: (300n * CKB).toString(), recipient_id: tester.id }]);
  const earnings = (await tester.send("GET", "/me/earnings")).body;
  assert.deepEqual([earnings.inReview, earnings.owed, earnings.received], ["0", (300n * CKB).toString(), "0"]);
});

test("nobody else can see or change a study, even with its ID", async () => {
  const [owner, stranger] = [await user(), await user()];
  const s = await published(owner), other = await published(stranger);
  const { id: attemptId, tester } = await attempted(s.invite);
  const finding = (await owner.send("POST", `/studies/${s.id}/findings`, { title: "x", suggestion: "", attemptIds: [attemptId] })).body.id;
  const base = `/studies/${s.id}`;
  for (const [method, url, body] of [
    ["GET", base], ["PUT", `${base}/draft`, { draft: s.draft, revision: s.revision }], ["POST", `${base}/publish`, { revision: 1 }], ["POST", `${base}/close`], ["POST", `${base}/invite`],
    ["GET", `${base}/responses`], ["GET", `${base}/responses/${attemptId}`], ["POST", `${base}/responses/${attemptId}/accept`],
    ["POST", `${base}/responses/${attemptId}/clarify`, { reason: "pin", note: "x" }], ["GET", `${base}/report`],
    ["POST", `${base}/findings`, { title: "x", suggestion: "", attemptIds: [attemptId] }], ["DELETE", `${base}/findings/${finding}`],
    ["GET", `/images/${s.imageId}`], ["GET", `/attempts/${attemptId}`], ["POST", `/attempts/${attemptId}/submit`, evidence],
    // An attempt from one study, reached through a study the caller does own.
    ["GET", `/studies/${other.id}/responses/${attemptId}`], ["POST", `/studies/${other.id}/responses/${attemptId}/accept`],
    ["POST", `/studies/${other.id}/findings`, { title: "x", suggestion: "", attemptIds: [attemptId] }],
    ["PUT", `/studies/${other.id}/findings/${finding}`, { title: "x", suggestion: "", attemptIds: [attemptId] }],
  ] as ["GET" | "POST" | "PUT" | "DELETE", string, object?][]) {
    assert.equal((await stranger.send(method, url, body)).status, 404, `${method} ${url}`);
  }
  assert.equal((await stranger.send("GET", "/studies/not-an-id")).status, 404);
  for (const url of [`${base}/report`, `${base}/responses`]) assert.equal((await tester.send("GET", url)).status, 404, "testers can't read results");
  const anonymous = await t.app.inject({ method: "GET", url: base });
  assert.equal(anonymous.statusCode, 401);
});

test("the screenshot opens only for the owner and people taking part", async () => {
  const [owner, tester] = [await user(), await user()];
  const s = await published(owner);
  const image = await owner.send("GET", `/images/${s.imageId}`);
  assert.equal(image.headers["content-type"], "image/webp");
  assert.equal(image.headers["cache-control"], "private, no-store");
  assert.equal((await tester.send("GET", `/images/${s.imageId}`)).status, 404);
  await claim(tester, s.invite);
  assert.equal((await tester.send("GET", `/images/${s.imageId}`)).status, 200);
  assert.equal((await t.app.inject({ method: "GET", url: `/images/${s.imageId}` })).statusCode, 401);
});

test("uploads are re-encoded, and anything that isn't a screenshot is refused", async () => {
  const owner = await user();
  const { id } = (await owner.send("POST", "/studies")).body;
  const original = await screenshot();
  assert(original.includes(secretText), "the test image must start with metadata");
  const { imageId } = (await owner.send("POST", `/studies/${id}/image`, original, "image/jpeg")).body;
  const stored = (await owner.send("GET", `/images/${imageId}`)).body as Buffer;
  assert(!stored.includes(secretText));
  assert.equal((await sharp(stored).metadata()).exif, undefined);

  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><script>alert(1)</script></svg>');
  assert.equal((await owner.send("POST", `/studies/${id}/image`, svg, "image/png")).status, 415, "SVG disguised as PNG");
  assert.equal((await owner.send("POST", `/studies/${id}/image`, svg, "image/svg+xml")).status, 415);
  assert.equal((await owner.send("POST", `/studies/${id}/image`, original.subarray(0, 300), "image/jpeg")).status, 415, "broken file");
  assert.equal((await owner.send("POST", `/studies/${id}/image`, Buffer.alloc(4 * 1024 * 1024 + 1), "image/png")).status, 413);
});

test("unlisted studies need their link, public ones are listed, and links can be replaced", async () => {
  const owner = await user(), tester = await user();
  const hidden = await published(owner, { access: "unlisted", name: "Hidden study" });
  const open = await published(owner, { access: "public", name: "Public study" });
  for (const url of ["/explore"]) {
    const listed = (await t.app.inject({ method: "GET", url })).json() as { id: string }[];
    assert(listed.some((s) => s.id === open.id) && !listed.some((s) => s.id === hidden.id));
  }
  assert.equal((await tester.send("GET", `/s/${hidden.id}`)).status, 404, "an ID alone doesn't open an unlisted study");
  assert.equal((await tester.send("GET", `/s/${open.id}`)).status, 200);
  assert.equal((await tester.send("POST", `/s/${hidden.id}/claim`, agree)).status, 404);
  assert.equal((await t.app.inject({ method: "GET", url: hidden.invite })).statusCode, 200, "a link opens before signing in");

  const { invitePath } = (await owner.send("POST", `/studies/${hidden.id}/invite`)).body;
  assert.notEqual(invitePath, hidden.invite);
  assert.equal((await tester.send("GET", hidden.invite)).status, 404);
  assert.equal((await tester.send("POST", `${hidden.invite}/claim`, agree)).status, 404);
  assert.equal((await tester.send("GET", invitePath)).status, 200);
  const { rows } = await t.pool.query("select encode(token_hash, 'hex') as h from invites");
  assert(!rows.some((r) => r.h.includes(Buffer.from(invitePath.slice(3), "base64url").toString("hex"))), "links aren't stored");
});

test("publishing uses exactly the terms that were reviewed, then locks them", async () => {
  const owner = await user();
  const s = await draftStudy(owner);
  const stale = await owner.send("PUT", `/studies/${s.id}/draft`, { draft: { ...s.draft, reward: 5 }, revision: 0 });
  assert.equal(stale.status, 409, "an older tab can't overwrite newer edits");
  const newer = await owner.send("PUT", `/studies/${s.id}/draft`, { draft: { ...s.draft, reward: 900 }, revision: s.revision });
  assert.equal((await owner.send("POST", `/studies/${s.id}/publish`, { revision: s.revision })).status, 409);
  assert.equal((await owner.send("POST", `/studies/${s.id}/publish`, { revision: newer.body.revision })).status, 200);
  assert.equal((await owner.send("PUT", `/studies/${s.id}/draft`, { draft: s.draft, revision: newer.body.revision })).status, 409);
});

test("the server checks drafts itself", async () => {
  const owner = await user();
  for (const [changes, message] of [
    [{ task: "  " }, /Describe what people/], [{ targetUrl: "http://example.com" }, /https/], [{ slots: 0 }, /between 1 and 100/],
    [{ slots: 2, followUpLimit: 3 }, /one follow-up per participant/], [{ followUpReward: 0 }, /follow-up reward/], [{ imageId: null }, /screenshot/],
  ] as [Partial<StudyDraft>, RegExp][]) {
    const s = await draftStudy(owner, changes);
    const result = await owner.send("POST", `/studies/${s.id}/publish`, { revision: s.revision });
    assert.equal(result.status, 422);
    assert.match(result.body.error.message, message);
  }
  const s = await draftStudy(owner, { followUpLimit: 0, followUpReward: 0, targetUrl: "" });
  assert.equal((await owner.send("POST", `/studies/${s.id}/publish`, { revision: s.revision })).status, 200, "no follow-ups and no link is fine");
  const bad = await owner.send("PUT", `/studies/${s.id}/draft`, { draft: { ...s.draft, reward: 1.5 }, revision: 1 });
  assert.equal(bad.status, 400);
  const other = await draftStudy(owner);
  const mine = await draftStudy(owner);
  assert.equal((await owner.send("PUT", `/studies/${mine.id}/draft`, { draft: { ...mine.draft, imageId: other.imageId }, revision: mine.revision })).status, 404);
});

test("unsafe product links are refused", () => {
  for (const bad of ["http://a.com", "javascript:alert(1)", "data:text/html,x", "https://localhost", "https://127.0.0.1", "https://[::1]", "https://10.0.0.1",
    "https://user:pw@a.com", "https://a.com:8443", "https://router.local", "https://db.internal", "https://0x7f.1", "nonsense"]) assert.equal(isSafeTarget(bad), false, bad);
  for (const good of ["https://ckbkeyway.dev/app?x=1#y", "https://sub.example.co.ke/"]) assert.equal(isSafeTarget(good), true, good);
});

test("joining needs consent, and owners can't join their own study", async () => {
  const owner = await user(), tester = await user();
  const s = await published(owner);
  assert.equal((await tester.send("POST", `${s.invite}/claim`, { newToProduct: true, agree: false })).status, 400);
  assert.equal((await tester.send("POST", `${s.invite}/claim`, {})).status, 400);
  assert.equal((await owner.send("POST", `${s.invite}/claim`, agree)).body.error.code, "own_study");
  assert.equal((await t.app.inject({ method: "POST", url: `${s.invite}/claim`, headers: { origin: "https://frictionless.test" }, payload: agree })).statusCode, 401);
});

test("full and closed studies say so, and finished work survives a late submit", async () => {
  const owner = await user(), tester = await user(), late = await user();
  const s = await published(owner, { slots: 1, followUpLimit: 1 });
  const id = await claim(tester, s.invite);
  assert.equal((await late.send("GET", s.invite)).body.state, "full");
  assert.equal((await late.send("POST", `${s.invite}/claim`, agree)).body.error.code, "full");
  await tester.send("PUT", `/attempts/${id}/prediction`, { prediction: "A fee" });
  await t.pool.query("update attempts set status = 'expired', slot = null, hold_expires_at = null where id = $1", [id]);
  assert.equal((await tester.send("POST", `/attempts/${id}/submit`, evidence)).status, 200, "the place is taken back when it's still free");
  await owner.send("POST", `/studies/${s.id}/close`);
  assert.equal((await late.send("GET", s.invite)).body.state, "closed");
  assert.equal((await owner.send("POST", `/studies/${s.id}/responses/${id}/accept`)).status, 200, "closing never cancels what's owed");
});

test("asking for a missing detail keeps the original answer and can't follow acceptance", async () => {
  const owner = await user();
  const s = await published(owner);
  const { tester, id } = await attempted(s.invite, { pin: null });
  const ask = () => owner.send("POST", `/studies/${s.id}/responses/${id}/clarify`, { reason: "pin", note: "Could you mark the amount?" });
  assert.equal((await ask()).status, 200);
  assert.equal((await ask()).body.error.code, "already_asked");
  assert.equal((await tester.send("GET", "/me/earnings")).body.rewards[0].state, "needs_reply");
  assert.equal((await tester.send("GET", `/attempts/${id}`)).body.clarification.note, "Could you mark the amount?");
  assert.equal((await tester.send("POST", `/attempts/${id}/clarification`, { reply: "Here", pin: { x: 0.5, y: 0.5 } })).status, 200);
  assert.equal((await tester.send("POST", `/attempts/${id}/clarification`, { reply: "Again", pin: null })).status, 409);
  const detail = (await owner.send("GET", `/studies/${s.id}/responses/${id}`)).body;
  assert.equal(detail.pin, null);
  assert.deepEqual(detail.clarifications[0].pin, { x: 0.5, y: 0.5 });
  await owner.send("POST", `/studies/${s.id}/responses/${id}/accept`);
  assert.equal((await ask()).body.error.code, "accepted");
});

test("researchers see a name only if the tester chose one", async () => {
  const owner = await user();
  const s = await published(owner);
  const { tester, id } = await attempted(s.invite);
  const seen = async () => (await owner.send("GET", `/studies/${s.id}/responses/${id}`)).body.name;
  assert.equal(await seen(), null);
  assert.equal((await tester.send("PUT", "/me/name", { name: "   " })).status, 400);
  assert.equal((await tester.send("PUT", "/me/name", { name: "x".repeat(33) })).status, 400);
  assert.equal((await tester.send("PUT", "/me/name", { name: "  Maya " })).status, 200);
  assert.equal(await seen(), "Maya");
  assert.equal((await tester.send("GET", "/me")).body.user.name, "Maya");
});

test("study spending counts only confirmed payments as paid", async () => {
  const owner = await user();
  const s = await published(owner);
  await attempted(s.invite);
  const spending = (await owner.send("GET", "/me/spending")).body;
  assert.deepEqual([spending.paid, spending.needsApproval, spending.studies[0].awaiting], ["0", (300n * CKB).toString(), 1]);
});
