import type { FastifyInstance } from "fastify";
import { clarifyReplyRequest, followUpReplyRequest, predictionRequest, submitRequest, type Attempt, type Earnings, type Spending } from "@frictionless/contracts";
import { savePrediction, submitAttempt, type Pool, type StepResult } from "@frictionless/db";
import { HttpError, ids, notFound, parse, type RequireUser } from "./http.ts";
import { findFollowUp, followUpState, rewardId, rewardState } from "./rewards.ts";

function check(result: StepResult): { saved: true } {
  if (result.ok) return { saved: true };
  if (result.reason === "not_found") throw notFound();
  throw new HttpError(409, result.reason, {
    already_saved: "This was already saved, and first answers can't be changed.",
    expired: "Your place was released because the test wasn't started in time. Open the study again to take a new place.",
    not_started: "Save what you expect before you send feedback.",
    full: "Your place was released and the study has since filled up or closed.",
  }[result.reason]);
}

export function registerAttempts(app: FastifyInstance, pool: Pool, requireUser: RequireUser): void {
  app.get("/attempts/:id", async (request): Promise<Attempt> => {
    const { id } = ids(request, "id");
    const { rows: [row] } = await pool.query(
      `select a.id, a.status, v.name, v.product, v.task, v.target_url, v.image_id, v.reward::text as reward, a.prediction,
         case when a.status = 'submitted' then ${rewardState} end as reward_state, ${rewardId} as reward_id,
         (select jsonb_build_object('id', c.id, 'reason', c.reason, 'note', c.note) from clarifications c
           where c.attempt_id = a.id and c.replied_at is null) as clarification,
         exists (select from prepared_invoices p where p.attempt_id = a.id and p.expires_at > now() + interval '1 hour') as prepared,
         exists (select from prepared_invoices p join follow_ups f on f.id = p.follow_up_id where f.attempt_id = a.id and p.expires_at > now() + interval '1 hour') as prepared_extra
       from attempts a join study_versions v on v.id = a.version_id where a.id = $1 and a.tester_id = $2`,
      [id, await requireUser(request)],
    );
    if (!row) throw notFound();
    return {
      id: row.id, status: row.status, studyName: row.name, product: row.product, task: row.task, imageId: row.image_id, reward: row.reward,
      // The product opens only after the first impression is saved.
      targetUrl: row.prediction === null ? null : row.target_url,
      prediction: row.prediction, rewardState: row.reward_state, rewardId: row.reward_id, clarification: row.clarification, followUp: await findFollowUp(pool, id),
      prepared: { attempt: row.prepared, followUp: row.prepared_extra },
    };
  });

  app.put("/attempts/:id/prediction", async (request) => {
    const userId = await requireUser(request);
    const { id } = ids(request, "id");
    const { prediction } = parse(predictionRequest, request.body);
    return check(await savePrediction(pool, id, userId, prediction));
  });

  app.post("/attempts/:id/submit", async (request) => {
    const userId = await requireUser(request);
    const { id } = ids(request, "id");
    return check(await submitAttempt(pool, id, userId, parse(submitRequest, request.body)));
  });

  app.post("/attempts/:id/clarification", async (request): Promise<{ saved: true }> => {
    const userId = await requireUser(request);
    const { id } = ids(request, "id");
    const { reply, pin } = parse(clarifyReplyRequest, request.body);
    const { rowCount } = await pool.query(
      `update clarifications c set reply = $3, pin_x = $4, pin_y = $5, replied_at = now() from attempts a
       where a.id = c.attempt_id and a.id = $1 and a.tester_id = $2 and c.replied_at is null`,
      [id, userId, reply, pin?.x ?? null, pin?.y ?? null],
    );
    if (!rowCount) throw new HttpError(409, "nothing_asked", "There's no open question on this attempt.");
    return { saved: true };
  });

  app.post("/attempts/:id/follow-up", async (request): Promise<{ saved: true }> => {
    const userId = await requireUser(request);
    const { id } = ids(request, "id");
    const body = parse(followUpReplyRequest, request.body, "Write a reply before you send it.");
    const { rowCount } = await pool.query(
      `update follow_ups set ${"reply" in body ? "reply = $3, replied_at = now()" : "declined_at = now()"}
       where attempt_id = $1 and tester_id = $2 and reply is null and declined_at is null`,
      "reply" in body ? [id, userId, body.reply] : [id, userId],
    );
    if (!rowCount) throw new HttpError(409, "nothing_asked", "There's no open question on this attempt.");
    return { saved: true };
  });

  app.get("/me/earnings", async (request): Promise<Earnings> => {
    const userId = await requireUser(request);
    const { rows } = await pool.query(
      `select "attemptId", kind, "studyName", product, amount, state from (
         select a.id as "attemptId", 'attempt' as kind, v.name as "studyName", v.product, v.reward::text as amount, ${rewardState} as state, a.submitted_at as at
         from attempts a join study_versions v on v.id = a.version_id where a.tester_id = $1 and a.status = 'submitted'
         union all
         select a.id, 'follow_up', v.name, v.product, f.reward::text, ${followUpState}, f.replied_at
         from follow_ups f join attempts a on a.id = f.attempt_id join study_versions v on v.id = a.version_id where f.tester_id = $1 and f.reply is not null
       ) all_rewards order by at desc`,
      [userId],
    );
    const { rows: questions } = await pool.query(
      `select f.attempt_id as "attemptId", v.name as "studyName", f.reward::text as amount
       from follow_ups f join attempts a on a.id = f.attempt_id join study_versions v on v.id = a.version_id
       where f.tester_id = $1 and f.reply is null and f.declined_at is null order by f.created_at desc`, [userId]);
    const total = (...states: string[]) => rows.filter((r) => states.includes(r.state)).reduce((sum, r) => sum + BigInt(r.amount), 0n).toString();
    return { inReview: total("in_review", "needs_reply"), owed: total("owed", "ready", "sending"), received: total("received"), rewards: rows, questions };
  });

  app.get("/me/spending", async (request): Promise<Spending> => {
    // Every piece of work that earns a reward: each attempt, and each answered follow-up at its own price.
    const { rows } = await pool.query(
      `with work as (
         select a.version_id, v.reward::bigint as amount, ${rewardState} as state, a.submitted_at as at
         from attempts a join study_versions v on v.id = a.version_id where a.status = 'submitted'
         union all
         select a.version_id, f.reward::bigint, ${followUpState}, f.replied_at
         from follow_ups f join attempts a on a.id = f.attempt_id where f.reply is not null
       )
       select s.id, v.name, count(*) filter (where w.state = 'received')::int as "paidCount", count(*) filter (where w.state <> 'received')::int as awaiting,
         coalesce(sum(w.amount) filter (where w.state = 'received'), 0)::text as paid, coalesce(sum(w.amount) filter (where w.state <> 'received'), 0)::text as unpaid
       from studies s join study_versions v on v.id = s.current_version_id join work w on w.version_id = v.id
       where s.owner_id = $1 group by s.id, v.id order by max(w.at) desc`,
      [await requireUser(request)],
    );
    const total = (key: "paid" | "unpaid") => rows.reduce((sum, row) => sum + BigInt(row[key]), 0n).toString();
    return { paid: total("paid"), needsApproval: total("unpaid"), studies: rows.map(({ unpaid: _unpaid, ...study }) => study) };
  });
}
