import type { FastifyInstance } from "fastify";
import { clarifyReplyRequest, predictionRequest, submitRequest, type Attempt, type Earnings, type Spending } from "@frictionless/contracts";
import { savePrediction, submitAttempt, type Pool, type StepResult } from "@frictionless/db";
import { HttpError, ids, notFound, parse, type RequireUser } from "./http.ts";
import { rewardId, rewardState } from "./rewards.ts";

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
           where c.attempt_id = a.id and c.replied_at is null) as clarification
       from attempts a join study_versions v on v.id = a.version_id where a.id = $1 and a.tester_id = $2`,
      [id, await requireUser(request)],
    );
    if (!row) throw notFound();
    return {
      id: row.id, status: row.status, studyName: row.name, product: row.product, task: row.task, imageId: row.image_id, reward: row.reward,
      // The product opens only after the first impression is saved.
      targetUrl: row.prediction === null ? null : row.target_url,
      prediction: row.prediction, rewardState: row.reward_state, rewardId: row.reward_id, clarification: row.clarification,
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

  app.get("/me/earnings", async (request): Promise<Earnings> => {
    const { rows } = await pool.query(
      `select a.id as "attemptId", v.name as "studyName", v.product, v.reward::text as amount, ${rewardState} as state
       from attempts a join study_versions v on v.id = a.version_id
       where a.tester_id = $1 and a.status = 'submitted' order by a.submitted_at desc`,
      [await requireUser(request)],
    );
    const total = (...states: string[]) => rows.filter((r) => states.includes(r.state)).reduce((sum, r) => sum + BigInt(r.amount), 0n).toString();
    return { inReview: total("in_review", "needs_reply"), owed: total("owed", "ready", "sending"), received: total("received"), rewards: rows };
  });

  app.get("/me/spending", async (request): Promise<Spending> => {
    const { rows } = await pool.query(
      `select s.id, v.name, v.reward::text as reward, count(*) filter (where ${rewardState} = 'received')::int as "paidCount",
         count(*) filter (where ${rewardState} <> 'received')::int as awaiting
       from studies s join study_versions v on v.id = s.current_version_id join attempts a on a.version_id = v.id and a.status = 'submitted'
       where s.owner_id = $1 group by s.id, v.id order by max(a.submitted_at) desc`,
      [await requireUser(request)],
    );
    const sum = (key: "paidCount" | "awaiting") => rows.reduce((total, row) => total + BigInt(row.reward) * BigInt(row[key]), 0n).toString();
    return {
      paid: sum("paidCount"), needsApproval: sum("awaiting"),
      studies: rows.map((r) => ({ id: r.id, name: r.name, paidCount: r.paidCount, awaiting: r.awaiting, paid: (BigInt(r.reward) * BigInt(r.paidCount)).toString() })),
    };
  });
}
