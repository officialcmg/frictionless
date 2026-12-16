import type { FastifyInstance } from "fastify";
import { transaction, type Db, type Pool } from "@frictionless/db";
import { HttpError, ids, notFound, type RequireUser } from "./http.ts";

export async function checkRetestEligibility(db: Db, versionId: string, userId: string) {
  const { rows: [result] } = await db.query("select returning_tester($1, $2) as seen", [versionId, userId]);
  if (result.seen) throw new HttpError(409, "returning_tester", "You tried an earlier version of this study. This round needs new testers.");
}

export function registerRetests(app: FastifyInstance, pool: Pool, requireUser: RequireUser, maxStudies: number) {
  async function source(db: Db, id: string, owner: string, lock = false) {
    const { rows: [study] } = await db.query(
      `select s.status, s.draft, v.id as version_id from studies s
       join study_versions v on v.id = s.current_version_id
       where s.id = $1 and s.owner_id = $2 ${lock ? "for update of s" : ""}`, [id, owner]);
    if (!study) throw notFound();
    // Separate read after taking the row lock so a competing creation is visible.
    const { rows: [info] } = await db.query(
      `select (select revised_study_id from retests where source_version_id = $1) as id,
        exists(select from attempts where version_id = $1 and status = 'submitted') as submitted,
        exists(select from attempts where version_id = $1 and hold_expires_at > now()) as active`, [study.version_id]);
    const reason = study.status !== "closed" ? "Close the original study before starting a retest."
      : info.active ? "Wait for the remaining testers to finish or their places to expire."
      : !info.submitted ? "The original study needs at least one response." : null;
    return { study, id: info.id as string | null, reason };
  }

  app.get("/studies/:id/retest", async request => {
    const { id, reason } = await source(pool, ids(request, "id").id, await requireUser(request));
    return { id, reason };
  });

  app.post("/studies/:id/retest", async request => {
    const owner = await requireUser(request);
    const original = ids(request, "id").id;
    return transaction(pool, async db => {
      const { study, id, reason } = await source(db, original, owner, true);
      if (id) return { id };
      if (reason) throw new HttpError(409, "not_ready", reason);
      // The original image stays private to its study. Upload the revised screen
      // and explicitly choose visibility before sending the new invitation.
      const draft = { ...study.draft, name: Array.from(study.draft.name).slice(0, 105).join("") + " · Retest",
        imageId: null, access: "unlisted" };
      const { rows: [next] } = await db.query(
        `insert into studies (owner_id, draft) select $1, $2
         where (select count(*) from studies where owner_id = $1) < $3 returning id`, [owner, draft, maxStudies]);
      if (!next) throw new HttpError(409, "too_many", `You can have up to ${maxStudies} studies.`);
      await db.query("insert into retests (revised_study_id, source_version_id) values ($1,$2)", [next.id, study.version_id]);
      return { id: next.id };
    });
  });
}
