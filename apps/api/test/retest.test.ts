import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { emptyDraft } from "@frictionless/contracts";
import { person, testApp, type Person } from "./helpers.ts";

test("retests keep both versions, exclude all earlier cohorts and never expose the source to another owner", async t => {
  const db = await testApp();
  t.after(() => db.close());
  const owner = await person(db.app);
  const first = await person(db.app);
  const second = await person(db.app);
  const image = await sharp({ create: { width: 400, height: 600, channels: 3, background: "blue" } }).png().toBuffer();
  const publish = async (id: string) => {
    const path = "/studies/" + id;
    const { draft } = (await owner.send("GET", path)).body;
    const { imageId } = (await owner.send("POST", path + "/image", image, "image/png")).body;
    const saved = await owner.send("PUT", path + "/draft", { revision: 0, draft: {
      ...emptyDraft, ...draft, name: draft.name || "First test", product: "Demo", task: "Try this screen", imageId,
    } });
    assert.equal((await owner.send("POST", path + "/publish", { revision: saved.body.revision })).status, 200);
    return (await owner.send("GET", path)).body.invitePath + "/claim";
  };
  const agree = { newToProduct: true, agree: true };
  const finish = async (tester: Person, claim: string) => {
    const result = await tester.send("POST", claim, agree);
    assert.equal(result.status, 200);
    const url = "/attempts/" + result.body.attemptId;
    await tester.send("PUT", url + "/prediction", { prediction: "I expect to see the next step." });
    assert.equal((await tester.send("POST", url + "/submit", { outcome: "finished", pin: null, pinDescription: "The button", explanation: "I saw the next step." })).status, 200);
  };
  const original = (await owner.send("POST", "/studies")).body.id;
  const path = "/studies/" + original;
  const invite = await publish(original);
  await finish(first, invite);
  assert.equal((await owner.send("POST", path + "/retest")).status, 409);
  const before = (await owner.send("GET", path + "/report")).body;
  await owner.send("POST", path + "/close");
  for (const method of ["GET", "POST"] as const) assert.equal((await first.send(method, path + "/retest")).status, 404);
  const created = await Promise.all(Array.from({ length: 5 }, () => owner.send("POST", path + "/retest")));
  const id = created[0]!.body.id;
  assert.ok(id && id !== original);
  assert.ok(created.every(r => r.status === 200 && r.body.id === id));
  assert.equal((await owner.send("GET", path + "/retest")).body.id, id);
  const draft = (await owner.send("GET", "/studies/" + id)).body.draft;
  assert.equal(draft.imageId, null);
  assert.equal(draft.access, "unlisted");
  assert.equal(draft.task, "Try this screen");
  const revised = await publish(id);
  assert.equal((await first.send("POST", revised, agree)).body.error.code, "returning_tester");
  await finish(second, revised);
  assert.deepEqual((await owner.send("GET", path + "/report")).body, before);
  await owner.send("POST", "/studies/" + id + "/close");
  const third = await publish((await owner.send("POST", "/studies/" + id + "/retest")).body.id);
  for (const prior of [first, second]) assert.equal((await prior.send("POST", third, agree)).status, 409);
});
