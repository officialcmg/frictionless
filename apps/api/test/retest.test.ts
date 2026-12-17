import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { migrate } from "@frictionless/db";
import { testDatabase } from "@frictionless/db/testing";
import { buildApp } from "../src/app.ts";
import { test } from "node:test";
import sharp from "sharp";
import { emptyDraft } from "@frictionless/contracts";
import { origin, person, testApp, type Person } from "./helpers.ts";

async function publish(owner: Person, id: string, color = "blue") {
  const image = await sharp({ create: { width: 400, height: 600, channels: 3, background: color } }).png().toBuffer();
  const path = "/studies/" + id;
  const { draft } = (await owner.send("GET", path)).body;
  const { imageId } = (await owner.send("POST", path + "/image", image, "image/png")).body;
  const saved = await owner.send("PUT", path + "/draft", { revision: 0, draft: {
    ...emptyDraft, ...draft, name: draft.name || "First test", product: "Demo", task: "Try this screen", imageId,
  } });
  assert.equal((await owner.send("POST", path + "/publish", { revision: saved.body.revision })).status, 200);
  return (await owner.send("GET", path)).body.invitePath + "/claim";
}

test("retests keep both versions, exclude all earlier cohorts and never expose the source to another owner", async t => {
  const db = await testApp();
  t.after(() => db.close());
  const owner = await person(db.app);
  const first = await person(db.app);
  const second = await person(db.app);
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
  const invite = await publish(owner, original);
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
  const outsider = await person(db.app);
  for (const method of ["GET", "POST"] as const) {
    assert.equal((await outsider.send(method, path + "/retest")).status, 404);
  }
  assert.equal((await outsider.send("GET", "/studies/" + id)).status, 404);
  const revised = await publish(owner, id, "green");
  const revisedPath = "/studies/" + id;
  assert.equal((await outsider.send("GET", revisedPath + "/report")).status, 404);
  const versions = async () => (await db.pool.query(
    "select * from study_versions where study_id in ($1,$2) order by study_id", [original, id])).rows;
  const published = await versions();
  assert.equal(published.length, 2);
  assert.notEqual(published[0].image_id, published[1].image_id);
  const refused = await first.send("POST", revised, agree);
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error.code, "returning_tester");
  assert.equal(refused.body.error.message, "You tried an earlier version of this study. This round needs new testers.");
  assert.equal((await db.pool.query(
    "select 1 from attempts where version_id = (select current_version_id from studies where id = $1)", [id])).rowCount, 0);
  await finish(second, revised);
  assert.deepEqual((await owner.send("GET", path + "/report")).body, before);
  await owner.send("POST", "/studies/" + id + "/close");
  const revisedReport = (await owner.send("GET", revisedPath + "/report")).body;
  for (const study of [path, revisedPath]) {
    const current = (await owner.send("GET", study)).body;
    const edit = await owner.send("PUT", study + "/draft", {
      revision: current.revision, draft: { ...current.draft, task: "Overwrite the task" },
    });
    assert.equal(edit.status, 409);
    assert.equal(edit.body.error.code, "published");
  }
  const third = await publish(owner, (await owner.send("POST", "/studies/" + id + "/retest")).body.id);
  for (const prior of [first, second]) assert.equal((await prior.send("POST", third, agree)).status, 409);
  assert.deepEqual(await versions(), published);
  assert.deepEqual((await owner.send("GET", path + "/report")).body, before);
  assert.deepEqual((await owner.send("GET", revisedPath + "/report")).body, revisedReport);
});

test("upgrading a populated 005 schema preserves the shared report and excludes its tester from a retest", async t => {
  const db = await testDatabase();
  t.after(() => db.drop());
  await db.pool.query("create table schema_migrations (name text primary key, checksum text not null, applied_at timestamptz not null default now())");
  for (const name of ["001_foundation.sql", "002_studies.sql", "003_study_flow.sql", "004_display_names.sql", "005_report_links.sql"]) {
    const sql = await readFile(new URL("../../../packages/db/migrations/" + name, import.meta.url), "utf8");
    await db.pool.query(sql);
    await db.pool.query("insert into schema_migrations (name, checksum) values ($1, $2)", [name, createHash("sha256").update(sql).digest("hex")]);
  }
  const app = buildApp({ webOrigin: origin, keywayAppId: "app_test", secureCookies: true, linkSecret: "x".repeat(32), payments: "on" }, db.pool);
  t.after(() => app.close());
  const owner = await person(app);
  const tester = await person(app);
  const id = (await owner.send("POST", "/studies")).body.id;
  const path = "/studies/" + id;
  await publish(owner, id);
  // Seed the pre-upgrade attempt directly. The current claim handler requires 006.
  await db.pool.query(`insert into attempts
    (version_id, tester_id, status, slot, consented_at, prediction, predicted_at, outcome, explanation, pin_description, submitted_at)
    select current_version_id, $2, 'submitted', 1, now(), 'Expected confirmation', now(), 'finished', 'I finished', 'Confirm', now()
    from studies where id = $1`, [id, tester.id]);
  assert.equal((await owner.send("POST", path + "/close")).status, 200);
  const { reportPath } = (await owner.send("POST", path + "/share")).body;
  const publicReport = await tester.send("GET", reportPath);
  assert.equal(publicReport.status, 200);
  assert.equal(publicReport.body.submitted, 1);
  const privateReport = (await owner.send("GET", path + "/report")).body;

  assert.deepEqual(await migrate(db.pool), ["006_retests.sql", "007_payment_via.sql", "008_payment_setups.sql", "009_automatic_grants.sql", "010_prepared_invoices.sql", "011_setup_safety.sql"]);
  assert.deepEqual(await migrate(db.pool), []);
  const retest = await owner.send("POST", path + "/retest");
  assert.equal(retest.status, 200);
  const claim = await publish(owner, retest.body.id, "green");
  const refused = await tester.send("POST", claim, { newToProduct: true, agree: true });
  assert.equal(refused.body.error.code, "returning_tester");
  assert.deepEqual((await tester.send("GET", reportPath)).body, publicReport.body);
  assert.deepEqual((await owner.send("GET", path + "/report")).body, privateReport);
});
