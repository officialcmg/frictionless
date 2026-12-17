import type { FastifyInstance } from "fastify";
import { invoiceRequest, maxFee, reportRequest, sendRequest, type Payment } from "@frictionless/contracts";
import { transaction, type Db, type Pool } from "@frictionless/db";
import { HttpError, ids, notFound, parse, type RequireUser } from "./http.ts";
import { testnetInvoiceAmount } from "./invoice.ts";

const MAX_INVOICE_HOURS = 48;

// The order is always: tester's invoice (open) → researcher approves (dispatched) → tester confirms (settled).
// The researcher's word alone never marks a reward as received.
export function registerPayments(app: FastifyInstance, pool: Pool, requireUser: RequireUser): void {
  /** Finds a reward for one of its two people. Locking it makes every payment step take turns. */
  async function findReward(db: Db, rewardId: string, userId: string, lock = false) {
    const { rows: [reward] } = await db.query(
      `select id, payer_id, recipient_id, amount::text as amount from rewards where id = $1 and $2 in (payer_id, recipient_id) ${lock ? "for update" : ""}`,
      [rewardId, userId],
    );
    if (!reward) throw notFound();
    return { id: reward.id as string, amount: BigInt(reward.amount), role: (reward.payer_id === userId ? "payer" : "recipient") as Payment["role"] };
  }

  const liveInvoice = async (db: Db, rewardId: string) => (await db.query(
    `select id, invoice, payment_hash as hash, max_fee::text as "maxFee", via_node as "viaNode", status, expires_at > now() as usable
     from invoice_attempts where reward_id = $1 and status <> 'void'`, [rewardId])).rows[0];

  const conflict = (code: string, message: string) => new HttpError(409, code, message);

  async function observe(db: Db, invoiceId: string, role: Payment["role"], status: "succeeded" | "failed", userId: string): Promise<void> {
    await db.query(
      `insert into receipt_observations (invoice_attempt_id, source, status, observed_by) values ($1, $2, $3, $4)
       on conflict (invoice_attempt_id, source, status) do nothing`,
      [invoiceId, role === "payer" ? "sender" : "recipient", status, userId],
    );
  }

  app.get("/rewards/:id", async (request): Promise<Payment> => {
    const userId = await requireUser(request);
    const { id } = ids(request, "id");
    const reward = await findReward(pool, id, userId);
    const live = await liveInvoice(pool, id);
    const { rows: [about] } = await pool.query(
      `select v.name as study, (select u.display_name from users u where u.id = r.recipient_id) as name, (select count(*)::int from attempts b where b.version_id = a.version_id and b.status = 'submitted'
         and (b.submitted_at, b.id) <= (a.submitted_at, a.id)) as number,
         exists (select from receipt_observations o where o.invoice_attempt_id = $2 and o.source = 'sender' and o.status = 'succeeded') as sent
       from rewards r left join follow_ups f on f.id = r.follow_up_id join attempts a on a.id = coalesce(r.attempt_id, f.attempt_id)
       join study_versions v on v.id = a.version_id where r.id = $1`, [id, live?.id ?? null]);
    const state = !live || (live.status === "open" && !live.usable) ? "needs_invoice"
      : live.status === "open" ? "ready" : live.status === "settled" ? "received" : about.sent ? "sent" : "sending";
    return {
      rewardId: id, role: reward.role, state, amount: reward.amount.toString(), maxFee: live?.maxFee ?? maxFee(reward.amount).toString(),
      studyName: about.study, participant: about.number, name: reward.role === "payer" ? about.name : null,
      invoice: state === "needs_invoice" ? null : live.invoice, paymentHash: live?.hash ?? null,
      viaNode: state === "ready" && reward.role === "payer" ? live.viaNode : null,
    };
  });

  /** The tester asks to be paid. A newer request replaces an older one only if nobody has started paying it. */
  app.post("/rewards/:id/invoice", async (request): Promise<{ saved: true }> => {
    const userId = await requireUser(request);
    const { id } = ids(request, "id");
    const body = parse(invoiceRequest, request.body, "That payment request isn't valid.");
    return transaction(pool, async (db) => {
      const reward = await findReward(db, id, userId, true);
      if (reward.role !== "recipient") throw notFound();
      if (testnetInvoiceAmount(body.invoice) !== reward.amount) throw new HttpError(422, "wrong_invoice", "That payment request isn't for this reward's amount on testnet.");
      const left = new Date(body.expiresAt).getTime() - Date.now();
      if (left < 60_000 || left > MAX_INVOICE_HOURS * 3_600_000) throw new HttpError(422, "wrong_expiry", "That payment request ends too soon or too late.");
      const live = await liveInvoice(db, id);
      if (live?.hash === body.paymentHash && live.invoice === body.invoice) return { saved: true };
      if (live?.status === "settled") throw conflict("already_paid", "This reward has already been paid.");
      if (live?.status === "dispatched") throw conflict("payment_started", "The researcher has already started this payment. Check whether it arrived.");
      if (live) await db.query("update invoice_attempts set status = 'void', closed_at = now() where id = $1", [live.id]);
      const { rowCount } = await db.query(
        `insert into invoice_attempts (reward_id, network, payment_hash, invoice, amount, max_fee, expires_at, via_node)
         values ($1, 'testnet', $2, $3, $4, $5, $6, $7) on conflict (network, payment_hash) do nothing`,
        [id, body.paymentHash, body.invoice, reward.amount.toString(), maxFee(reward.amount).toString(), body.expiresAt, body.viaNode],
      );
      if (!rowCount) throw conflict("hash_used", "That payment request was already used. Make a new one.");
      return { saved: true };
    });
  });

  /**
   * Called after the researcher approves the final amount and fee, immediately before their wallet sends.
   * It succeeds once. A second tab, a double click or a reload gets refused, so one approval can't become two payments.
   */
  app.post("/rewards/:id/send", async (request): Promise<{ send: true }> => {
    const userId = await requireUser(request);
    const { id } = ids(request, "id");
    const { paymentHash, fee } = parse(sendRequest, request.body);
    return transaction(pool, async (db) => {
      const reward = await findReward(db, id, userId, true);
      if (reward.role !== "payer") throw notFound();
      const live = await liveInvoice(db, id);
      if (live?.status === "settled") throw conflict("already_paid", "This reward has already been paid.");
      if (live?.status === "dispatched") throw conflict("payment_started", "This payment has already started. Check its status instead of paying again.");
      if (!live || !live.usable || live.hash !== paymentHash) throw conflict("changed", "The tester's payment request changed or ran out. Nothing was sent.");
      if (BigInt(fee) > BigInt(live.maxFee)) throw conflict("fee_too_high", "The fee is higher than this study allows. Nothing was sent.");
      await db.query("update invoice_attempts set status = 'dispatched', dispatched_at = now() where id = $1", [live.id]);
      return { send: true };
    });
  });

  /** What one person's wallet says happened. */
  app.post("/rewards/:id/report", async (request): Promise<{ saved: true }> => {
    const userId = await requireUser(request);
    const { id } = ids(request, "id");
    const { paymentHash, status } = parse(reportRequest, request.body);
    return transaction(pool, async (db) => {
      const reward = await findReward(db, id, userId, true);
      const live = await liveInvoice(db, id);
      if (!live || live.hash !== paymentHash) throw conflict("changed", "This payment request has been replaced. Reload the page.");
      if (reward.role === "payer" && live.status === "open") throw conflict("not_started", "This payment hasn't started.");
      if (live.status === "settled") {
        if (status === "succeeded") await observe(db, live.id, reward.role, status, userId);
        return { saved: true };
      }
      await observe(db, live.id, reward.role, status, userId);
      if (status === "failed") {
        // The researcher's wallet gave up for good, or the tester's wallet cancelled its request. Either way it can't be paid now.
        await db.query("update invoice_attempts set status = 'void', closed_at = now() where id = $1", [live.id]);
      } else if (reward.role === "recipient") {
        if (live.status === "open") await db.query("update invoice_attempts set status = 'dispatched', dispatched_at = now() where id = $1", [live.id]);
        await db.query("update invoice_attempts set status = 'settled', closed_at = now() where id = $1", [live.id]);
      }
      return { saved: true };
    });
  });
}
