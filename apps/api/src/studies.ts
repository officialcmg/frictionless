import { registerRetests, checkRetestEligibility } from "./retest.ts";
import { createHash, createHmac } from "node:crypto";
import type { FastifyInstance } from "fastify";
import sharp, { type OutputInfo } from "sharp";
import {
  budget, clarifyRequest, followUpRequest, draftProblems, emptyDraft, findingRequest, publishRequest, saveDraftRequest, SHANNONS_PER_CKB, studyDraft,
  claimRequest, type Finding, type Invitation, type Listing, type PublicReport, type Report, type Response, type ResponseDetail, type ResponseRow, type Study, type StudySummary,
} from "@frictionless/contracts";
import { claimSlot, transaction, type Db, type Pool } from "@frictionless/db";
import { HttpError, ids, isId, notFound, parse, type RequireUser } from "./http.ts";
import { createQueue } from "./limits.ts";
import { usePrepared } from "./payments.ts";
import { findFollowUp, followUpState, rewardId, rewardState, toPin } from "./rewards.ts";

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_STUDIES = 50;
const shannons = (ckb: number) => (BigInt(ckb) * SHANNONS_PER_CKB).toString();
const tokenHash = (token: string) => createHash("sha256").update(token).digest();

// Resizing a large screenshot takes a lot of memory, so only two happen at once.
const oneImage = createQueue(2);

export function registerStudies(app: FastifyInstance, pool: Pool, requireUser: RequireUser, linkSecret: string): void {
  registerRetests(app, pool, requireUser, MAX_STUDIES);
  // Links can be shown again later without storing them: each is made from its invite's ID and a server secret.
  const inviteToken = (id: string) => createHmac("sha256", linkSecret).update(`invite:${id}`).digest("base64url");

  async function addInvite(db: Db, studyId: string): Promise<void> {
    const { rows: [{ id }] } = await db.query("select gen_random_uuid() as id");
    await db.query("insert into invites (id, study_id, token_hash) values ($1, $2, $3)", [id, studyId, tokenHash(inviteToken(id))]);
  }

  const reportToken = (id: string) => createHmac("sha256", linkSecret).update(`report:${id}`).digest("base64url");

  /** Someone else's study looks the same as one that doesn't exist. */
  async function ownStudy(db: Db, studyId: string, userId: string, lock = false) {
    const { rows: [study] } = await db.query(
      `select * from studies where id = $1 and owner_id = $2 ${lock ? "for update" : ""}`, [studyId, userId]);
    if (!study) throw notFound();
    return study;
  }

  async function ownPublished(db: Db, studyId: string, userId: string, lock = false): Promise<{ versionId: string }> {
    const study = await ownStudy(db, studyId, userId, lock);
    if (!study.current_version_id) throw new HttpError(409, "not_published", "Publish this study first.");
    return { versionId: study.current_version_id };
  }

  app.get("/studies", async (request): Promise<StudySummary[]> => {
    const { rows } = await pool.query(
      `select s.id, s.draft ->> 'name' as name, s.draft ->> 'product' as product, s.status,
         count(a.id) filter (where a.status = 'submitted')::int as submitted,
         coalesce(v.slots, (s.draft ->> 'slots')::int, 0) as slots,
         count(a.id) filter (where a.status = 'submitted' and not exists (select from rewards r where r.attempt_id = a.id))::int as "awaitingReview",
         s.updated_at as "updatedAt"
       from studies s left join study_versions v on v.id = s.current_version_id left join attempts a on a.version_id = v.id
       where s.owner_id = $1 group by s.id, v.id order by s.updated_at desc`,
      [await requireUser(request)],
    );
    return rows;
  });

  app.post("/studies", async (request, reply): Promise<{ id: string }> => {
    const userId = await requireUser(request);
    const { rows: [study] } = await pool.query(
      `insert into studies (owner_id, draft) select $1, $2 where (select count(*) from studies where owner_id = $1) < $3 returning id`,
      [userId, emptyDraft, MAX_STUDIES],
    );
    if (!study) throw new HttpError(409, "too_many", `You can have up to ${MAX_STUDIES} studies.`);
    reply.status(201);
    return study;
  });

  app.get("/studies/:id", async (request): Promise<Study> => {
    const study = await ownStudy(pool, ids(request, "id").id, await requireUser(request));
    const { rows: [counts] } = await pool.query(
      `select v.max_spend as "maxSpend",
         (select count(*)::int from attempts a where a.version_id = v.id and a.status = 'submitted') as submitted,
         (select count(*)::int from attempts a where a.version_id = v.id and a.hold_expires_at > now()) as "inProgress",
         (select count(*)::int from attempts a where a.version_id = v.id and a.status = 'submitted'
           and not exists (select from rewards r where r.attempt_id = a.id)) as "awaitingReview"
       from study_versions v where v.id = $1`,
      [study.current_version_id],
    );
    const { rows: [invite] } = await pool.query(
      "select id from invites where study_id = $1 and revoked_at is null order by created_at desc limit 1", [study.id]);
    const { rows: [report] } = await pool.query("select id from report_links where study_id = $1 and revoked_at is null", [study.id]);
    return {
      id: study.id, status: study.status, revision: study.revision, draft: studyDraft.parse(study.draft),
      maxSpend: counts?.maxSpend ?? null, submitted: counts?.submitted ?? 0, inProgress: counts?.inProgress ?? 0,
      awaitingReview: counts?.awaitingReview ?? 0, invitePath: invite ? `/s/${inviteToken(invite.id)}` : null,
      reportPath: report ? `/r/${reportToken(report.id)}` : null,
    };
  });

  app.put("/studies/:id/draft", async (request): Promise<{ revision: number }> => {
    const userId = await requireUser(request);
    const { id } = ids(request, "id");
    const { draft, revision } = parse(saveDraftRequest, request.body, "Part of this draft isn't valid. Check the amounts and try again.");
    return transaction(pool, async (db) => {
      const study = await ownStudy(db, id, userId, true);
      if (study.status !== "draft") throw new HttpError(409, "published", "This study is published, so its terms can't change.");
      if (study.revision !== revision) throw new HttpError(409, "changed_elsewhere", "This draft was changed in another tab. Reload to see the latest version.");
      if (draft.imageId && !(await db.query("select 1 from images where id = $1 and study_id = $2", [draft.imageId, id])).rowCount) throw notFound();
      const { rows: [saved] } = await db.query(
        "update studies set draft = $2, access = $3, revision = revision + 1, updated_at = now() where id = $1 returning revision",
        [id, draft, draft.access],
      );
      return saved;
    });
  });

  // Images arrive as raw bytes. This parser applies only inside this scope.
  app.register(async (scope) => {
    scope.addContentTypeParser(["image/png", "image/jpeg", "image/webp"], { parseAs: "buffer", bodyLimit: MAX_IMAGE_BYTES }, (_request, body, done) => done(null, body));
    scope.post("/studies/:id/image", { bodyLimit: MAX_IMAGE_BYTES }, async (request, reply): Promise<{ imageId: string }> => {
      const userId = await requireUser(request);
      const { id } = ids(request, "id");
      const study = await ownStudy(pool, id, userId);
      if (study.status !== "draft") throw new HttpError(409, "published", "This study is published, so its terms can't change.");
      const refused = () => new HttpError(415, "bad_image", "Use a PNG, JPEG or WebP screenshot up to 4 MB.");
      if (!Buffer.isBuffer(request.body)) throw refused();
      let image: { data: Buffer; info: OutputInfo };
      try {
        const body = request.body;
        image = await oneImage(async () => {
          const source = sharp(body, { limitInputPixels: 40_000_000, failOn: "error" });
          const { format } = await source.metadata();
          if (!["png", "jpeg", "webp"].includes(format ?? "")) throw refused();
          // Decoding and encoding again drops location data, comments and anything hidden in the file.
          return source.rotate().resize({ width: 2000, height: 3000, fit: "inside", withoutEnlargement: true })
            .webp({ quality: 88 }).toBuffer({ resolveWithObject: true });
        });
      } catch { throw refused(); }
      const { rows: [saved] } = await pool.query(
        `with old as (delete from images where study_id = $1 and id is distinct from ($5::jsonb ->> 'imageId')::uuid)
         insert into images (study_id, content_type, width, height, data) values ($1, 'image/webp', $2, $3, $4) returning id`,
        [id, image.info.width, image.info.height, image.data, study.draft],
      );
      reply.status(201);
      return { imageId: saved.id };
    });
  });

  // Only the owner, and people holding a place in the study, can open its screenshot.
  app.get("/images/:id", async (request, reply) => {
    const userId = await requireUser(request);
    const { rows: [image] } = await pool.query(
      `select i.content_type, i.data from images i join studies s on s.id = i.study_id
       where i.id = $1 and (s.owner_id = $2 or exists (
         select from attempts a join study_versions v on v.id = a.version_id where v.image_id = i.id and a.tester_id = $2))`,
      [ids(request, "id").id, userId],
    );
    if (!image) throw notFound();
    return reply.type(image.content_type).header("content-disposition", "inline").header("content-security-policy", "default-src 'none'; sandbox").send(image.data);
  });

  app.post("/studies/:id/publish", async (request): Promise<{ id: string }> => {
    const userId = await requireUser(request);
    const { id } = ids(request, "id");
    const { revision } = parse(publishRequest, request.body);
    return transaction(pool, async (db) => {
      const study = await ownStudy(db, id, userId, true);
      if (study.status !== "draft") return { id };
      if (study.revision !== revision) throw new HttpError(409, "changed_elsewhere", "This draft changed after you reviewed it. Check it again before publishing.");
      const draft = studyDraft.parse(study.draft);
      const problem = Object.values(draftProblems(draft))[0];
      if (problem) throw new HttpError(422, "incomplete", problem);
      const { rows: [version] } = await db.query(
        `insert into study_versions (study_id, number, name, product, target_url, task, learning_goal, slots, reward,
           follow_up_reward, follow_up_limit, fee_allowance, device, minutes, experience, image_id)
         values ($1, 1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) returning id`,
        [id, draft.name.trim(), draft.product.trim(), draft.targetUrl.trim() || null, draft.task.trim(), draft.learningGoal.trim(),
          draft.slots, shannons(draft.reward), shannons(draft.followUpReward), draft.followUpLimit, shannons(budget(draft).fees),
          draft.device, draft.minutes, draft.experience.trim(), draft.imageId],
      );
      await db.query("update studies set status = 'open', access = $2, current_version_id = $3, updated_at = now() where id = $1", [id, draft.access, version.id]);
      await addInvite(db, id);
      return { id };
    });
  });

  app.post("/studies/:id/close", async (request): Promise<{ id: string }> => {
    const userId = await requireUser(request);
    const { id } = ids(request, "id");
    await ownPublished(pool, id, userId);
    // Work already started or submitted is unaffected, and stays owed.
    await pool.query("update studies set status = 'closed', updated_at = now() where id = $1", [id]);
    return { id };
  });

  /** Turns off every link shared so far and makes a new one. */
  app.post("/studies/:id/invite", async (request): Promise<{ invitePath: string }> => {
    const userId = await requireUser(request);
    const { id } = ids(request, "id");
    await transaction(pool, async (db) => {
      await ownPublished(db, id, userId, true);
      await db.query("update invites set revoked_at = now() where study_id = $1 and revoked_at is null", [id]);
      await addInvite(db, id);
    });
    const { rows: [invite] } = await pool.query("select id from invites where study_id = $1 and revoked_at is null order by created_at desc limit 1", [id]);
    return { invitePath: `/s/${inviteToken(invite.id)}` };
  });

  app.post("/studies/:id/share", async (request): Promise<{ reportPath: string }> => {
    const userId = await requireUser(request);
    const { id } = ids(request, "id");
    return transaction(pool, async (db) => {
      await ownPublished(db, id, userId, true);
      const { rows: [live] } = await db.query("select id from report_links where study_id = $1 and revoked_at is null", [id]);
      if (live) return { reportPath: `/r/${reportToken(live.id)}` };
      const { rows: [{ id: linkId }] } = await db.query("select gen_random_uuid() as id");
      await db.query("insert into report_links (id, study_id, token_hash) values ($1, $2, $3)", [linkId, id, tokenHash(reportToken(linkId))]);
      return { reportPath: `/r/${reportToken(linkId)}` };
    });
  });

  app.delete("/studies/:id/share", async (request): Promise<{ off: true }> => {
    const { id } = ids(request, "id");
    await ownPublished(pool, id, await requireUser(request));
    await pool.query("update report_links set revoked_at = now() where study_id = $1 and revoked_at is null", [id]);
    return { off: true };
  });

  // Open to anyone with the link. Built from separate totals, so private answers can't slip in.
  app.get("/r/:token", async (request): Promise<PublicReport> => {
    const { rows: [study] } = await pool.query(
      `select v.id, v.name as "studyName", v.product,
         count(a.id)::int as submitted, count(a.id) filter (where a.outcome = 'finished')::int as finished, count(a.id) filter (where a.outcome = 'stopped')::int as stopped
       from report_links l join studies s on s.id = l.study_id join study_versions v on v.id = s.current_version_id
       left join attempts a on a.version_id = v.id and a.status = 'submitted'
       where l.token_hash = $1 and l.revoked_at is null group by v.id`,
      [tokenHash((request.params as { token: string }).token)],
    );
    if (!study) throw new HttpError(404, "bad_link", "This report isn't shared any more.");
    const { id: versionId, ...totals } = study;
    const { rows: findings } = await pool.query(
      `select f.title, f.suggestion, count(*)::int as count from findings f join finding_attempts fa on fa.finding_id = f.id
       where f.version_id = $1 group by f.id order by count(*) desc, f.created_at`, [versionId]);
    return { ...totals, findings };
  });

  app.get("/explore", async (): Promise<Listing[]> => {
    const { rows } = await pool.query(
      `select s.id, v.name, v.product, v.task, v.minutes, v.device, v.reward::text as reward,
         (select count(*) from attempts a where a.version_id = v.id and (a.status = 'submitted' or a.hold_expires_at > now())) >= v.slots as full
       from studies s join study_versions v on v.id = s.current_version_id
       where s.status = 'open' and s.access = 'public' order by v.published_at desc limit 60`,
    );
    return rows;
  });

  /** A study opens by its ID only when it's public. Everything else needs a working link. */
  async function openStudy(ref: string, userId: string | null) {
    const byId = isId(ref);
    const { rows: [study] } = await pool.query(
      `select s.id, s.owner_id, s.status, v.id as version_id, v.name, v.product, v.task, v.target_url, v.minutes, v.device, v.experience,
         v.reward::text as reward, v.follow_up_reward::text as follow_up_reward, v.follow_up_limit,
         (select count(*) from attempts a where a.version_id = v.id and (a.status = 'submitted' or a.hold_expires_at > now())) >= v.slots as full
       from studies s join study_versions v on v.id = s.current_version_id
       where ${byId
         ? "s.id = $1 and (s.access = 'public' or s.owner_id = $2)"
         : "$2::uuid is not distinct from $2 and exists (select from invites i where i.study_id = s.id and i.token_hash = $1 and i.revoked_at is null)"}`,
      [byId ? ref : tokenHash(ref), userId],
    );
    if (!study) throw new HttpError(404, "bad_link", "This link isn't active. Ask the researcher for a new one.");
    return study;
  }

  app.get("/s/:ref", async (request): Promise<Invitation> => {
    const userId = await requireUser(request).catch(() => null);
    const study = await openStudy((request.params as { ref: string }).ref, userId);
    const { rows: [attempt] } = userId
      ? await pool.query("select id, status from attempts where version_id = $1 and tester_id = $2", [study.version_id, userId])
      : { rows: [] };
    return {
      id: study.id, name: study.name, product: study.product, task: study.task,
      targetHost: study.target_url ? new URL(study.target_url).hostname : null,
      minutes: study.minutes, device: study.device, experience: study.experience, reward: study.reward,
      followUpReward: study.follow_up_limit > 0 ? study.follow_up_reward : null,
      state: study.status !== "open" ? "closed" : study.full ? "full" : "open",
      isOwner: study.owner_id === userId, attempt: attempt ?? null,
    };
  });

  app.post("/s/:ref/claim", async (request): Promise<{ attemptId: string }> => {
    const userId = await requireUser(request);
    const study = await openStudy((request.params as { ref: string }).ref, userId);
    parse(claimRequest, request.body);
    await checkRetestEligibility(pool, study.version_id, userId);
    const result = await claimSlot(pool, study.version_id, userId);
    if (result.ok) return { attemptId: result.attemptId };
    throw new HttpError(409, result.reason, {
      not_open: "This study is closed.",
      own_study: "You can't take part in your own study.",
      already_submitted: "You've already taken part in this study.",
      full: "All places in this study are taken.",
    }[result.reason]);
  });

  // Researchers see a display name if the tester chose one, otherwise a number. Never an account, address or email.
  const responses = `select a.*, (select u.display_name from users u where u.id = a.tester_id) as name, row_number() over (order by a.submitted_at, a.id)::int as number, ${rewardState} as reward_state, ${rewardId} as reward_id
    from attempts a where a.version_id = $1 and a.status = 'submitted'`;
  const toResponse = (row: any): Response => ({
    id: row.id, number: row.number, name: row.name, outcome: row.outcome, pinDescription: row.pin_description, submittedAt: row.submitted_at, rewardState: row.reward_state, rewardId: row.reward_id,
  });

  app.get("/studies/:id/responses", async (request): Promise<ResponseRow[]> => {
    const { versionId } = await ownPublished(pool, ids(request, "id").id, await requireUser(request));
    const { rows } = await pool.query(
      `select r.*, f.reward::text as extra_amount, case when f.id is not null then ${followUpState} end as extra_state
       from (${responses}) r left join follow_ups f on f.attempt_id = r.id and f.reply is not null order by r.number`, [versionId]);
    return rows.map((row) => ({ ...toResponse(row), extra: row.extra_amount === null ? null : { amount: row.extra_amount, state: row.extra_state } }));
  });

  app.get("/studies/:id/responses/:attemptId", async (request): Promise<ResponseDetail> => {
    const { id, attemptId } = ids(request, "id", "attemptId");
    const { versionId } = await ownPublished(pool, id, await requireUser(request));
    const { rows: [row] } = await pool.query(
      `select r.*, v.image_id, v.reward::text as reward, v.follow_up_reward::text as follow_up_reward,
         v.follow_up_limit - (select count(*)::int from follow_ups f join attempts b on b.id = f.attempt_id where b.version_id = v.id) as follow_ups_left
       from (${responses}) r join study_versions v on v.id = r.version_id where r.id = $2`, [versionId, attemptId]);
    if (!row) throw notFound();
    const { rows: clarifications } = await pool.query(
      "select id, reason, note, reply, pin_x, pin_y from clarifications where attempt_id = $1 order by created_at", [attemptId]);
    return {
      ...toResponse(row), imageId: row.image_id, prediction: row.prediction, explanation: row.explanation, reward: row.reward,
      pin: toPin(row.pin_x, row.pin_y),
      clarifications: clarifications.map((c) => ({ id: c.id, reason: c.reason, note: c.note, reply: c.reply, pin: toPin(c.pin_x, c.pin_y) })),
      followUp: await findFollowUp(pool, attemptId), followUpReward: row.follow_up_reward, followUpsLeft: row.follow_ups_left,
    };
  });

  /** Locks a submitted attempt in the caller's own study, so accepting and asking can't cross over. */
  async function lockAttempt(db: Db, versionId: string, attemptId: string) {
    const { rows: [attempt] } = await db.query(
      "select id, tester_id from attempts where id = $1 and version_id = $2 and status = 'submitted' for update", [attemptId, versionId]);
    if (!attempt) throw notFound();
    const accepted = (await db.query("select 1 from rewards where attempt_id = $1", [attemptId])).rowCount === 1;
    return { testerId: attempt.tester_id as string, accepted };
  }

  app.post("/studies/:id/responses/:attemptId/accept", async (request): Promise<{ accepted: true }> => {
    const userId = await requireUser(request);
    const { id, attemptId } = ids(request, "id", "attemptId");
    return transaction(pool, async (db) => {
      const { versionId } = await ownPublished(db, id, userId);
      const { testerId, accepted } = await lockAttempt(db, versionId, attemptId);
      // The amount comes from the published terms, never from the browser. Finishing and stopping earn the same.
      if (!accepted) {
        const { rows: [reward] } = await db.query(
          "insert into rewards (attempt_id, payer_id, recipient_id, amount) select $1, $2, $3, reward from study_versions where id = $4 returning id",
          [attemptId, userId, testerId, versionId]);
        await usePrepared(db, reward.id);
      }
      return { accepted: true };
    });
  });

  app.post("/studies/:id/responses/:attemptId/clarify", async (request): Promise<{ asked: true }> => {
    const userId = await requireUser(request);
    const { id, attemptId } = ids(request, "id", "attemptId");
    const { reason, note } = parse(clarifyRequest, request.body);
    return transaction(pool, async (db) => {
      const { versionId } = await ownPublished(db, id, userId);
      const { accepted } = await lockAttempt(db, versionId, attemptId);
      if (accepted) throw new HttpError(409, "accepted", "You've already accepted this attempt.");
      const { rowCount } = await db.query(
        "insert into clarifications (attempt_id, reason, note) values ($1, $2, $3) on conflict (attempt_id) where replied_at is null do nothing", [attemptId, reason, note]);
      if (!rowCount) throw new HttpError(409, "already_asked", "You've already asked. Wait for the tester's reply.");
      return { asked: true };
    });
  });

  /** One optional paid question, only after the first reward has arrived, and never beyond the published limit. */
  app.post("/studies/:id/responses/:attemptId/follow-up", async (request): Promise<{ asked: true }> => {
    const userId = await requireUser(request);
    const { id, attemptId } = ids(request, "id", "attemptId");
    const { question } = parse(followUpRequest, request.body);
    return transaction(pool, async (db) => {
      // Locking the study makes questions to different testers take turns, so the limit holds.
      const { versionId } = await ownPublished(db, id, userId, true);
      const { testerId } = await lockAttempt(db, versionId, attemptId);
      const { rows: [state] } = await db.query(
        `select ${rewardState} as reward, v.follow_up_limit > (select count(*) from follow_ups f join attempts b on b.id = f.attempt_id where b.version_id = v.id) as room
         from attempts a join study_versions v on v.id = a.version_id where a.id = $1`, [attemptId]);
      if (state.reward !== "received") throw new HttpError(409, "not_paid", "Pay the first reward before you ask a follow-up.");
      if (await findFollowUp(db, attemptId)) throw new HttpError(409, "already_asked", "You've already asked this tester a follow-up.");
      if (!state.room) throw new HttpError(409, "limit", "You've used all the follow-ups in this study's budget.");
      await db.query(
        "insert into follow_ups (attempt_id, tester_id, question, reward) select $1, $2, $3, follow_up_reward from study_versions where id = $4",
        [attemptId, testerId, question, versionId]);
      return { asked: true };
    });
  });

  app.post("/studies/:id/responses/:attemptId/follow-up/accept", async (request): Promise<{ accepted: true }> => {
    const userId = await requireUser(request);
    const { id, attemptId } = ids(request, "id", "attemptId");
    return transaction(pool, async (db) => {
      const { versionId } = await ownPublished(db, id, userId);
      await lockAttempt(db, versionId, attemptId);
      const { rows: [reward] } = await db.query(
        `insert into rewards (follow_up_id, payer_id, recipient_id, amount) select id, $2, tester_id, reward from follow_ups
         where attempt_id = $1 and reply is not null on conflict (follow_up_id) do update set follow_up_id = excluded.follow_up_id where false returning id`, [attemptId, userId]);
      if (reward) await usePrepared(db, reward.id);
      else if ((await findFollowUp(db, attemptId))?.state !== "replied") throw new HttpError(409, "no_reply", "The tester hasn't replied yet.");
      return { accepted: true };
    });
  });

  app.get("/studies/:id/report", async (request): Promise<Report> => {
    const { versionId } = await ownPublished(pool, ids(request, "id").id, await requireUser(request));
    const { rows: attempts } = await pool.query(responses, [versionId]);
    const { rows: [version] } = await pool.query("select image_id from study_versions where id = $1", [versionId]);
    const { rows: findings } = await pool.query(
      `select f.id, f.title, f.suggestion, array_agg(fa.attempt_id) as attempt_ids from findings f join finding_attempts fa on fa.finding_id = f.id
       where f.version_id = $1 group by f.id order by count(*) desc, f.created_at`, [versionId]);
    const finished = attempts.filter((a) => a.outcome === "finished").length;
    return {
      submitted: attempts.length, finished, stopped: attempts.length - finished, imageId: version.image_id,
      findings: findings.map((f): Finding => ({
        id: f.id, title: f.title, suggestion: f.suggestion,
        attempts: attempts.filter((a) => f.attempt_ids.includes(a.id)).sort((a, b) => a.number - b.number)
          .map((a) => ({ id: a.id, number: a.number, name: a.name, pin: toPin(a.pin_x, a.pin_y), prediction: a.prediction })),
      })),
    };
  });

  async function linkAttempts(db: Db, findingId: string, versionId: string, attemptIds: string[]): Promise<void> {
    const unique = [...new Set(attemptIds)];
    const { rowCount } = await db.query(
      `insert into finding_attempts (finding_id, version_id, attempt_id)
       select $1, $2, id from attempts where version_id = $2 and status = 'submitted' and id = any($3::uuid[])`, [findingId, versionId, unique]);
    if (rowCount !== unique.length) throw notFound();
  }

  app.post("/studies/:id/findings", async (request, reply): Promise<{ id: string }> => {
    const userId = await requireUser(request);
    const { id } = ids(request, "id");
    const body = parse(findingRequest, request.body);
    reply.status(201);
    return transaction(pool, async (db) => {
      const { versionId } = await ownPublished(db, id, userId);
      const { rows: [finding] } = await db.query("insert into findings (version_id, title, suggestion) values ($1, $2, $3) returning id", [versionId, body.title, body.suggestion]);
      await linkAttempts(db, finding.id, versionId, body.attemptIds);
      return finding;
    });
  });

  app.put("/studies/:id/findings/:findingId", async (request): Promise<{ id: string }> => {
    const userId = await requireUser(request);
    const { id, findingId } = ids(request, "id", "findingId");
    const body = parse(findingRequest, request.body);
    return transaction(pool, async (db) => {
      const { versionId } = await ownPublished(db, id, userId);
      const { rowCount } = await db.query("update findings set title = $3, suggestion = $4 where id = $1 and version_id = $2", [findingId, versionId, body.title, body.suggestion]);
      if (!rowCount) throw notFound();
      await db.query("delete from finding_attempts where finding_id = $1", [findingId]);
      await linkAttempts(db, findingId, versionId, body.attemptIds);
      return { id: findingId };
    });
  });

  app.delete("/studies/:id/findings/:findingId", async (request): Promise<{ deleted: true }> => {
    const { id, findingId } = ids(request, "id", "findingId");
    const { versionId } = await ownPublished(pool, id, await requireUser(request));
    const { rowCount } = await pool.query("delete from findings where id = $1 and version_id = $2", [findingId, versionId]);
    if (!rowCount) throw notFound();
    return { deleted: true };
  });
}
