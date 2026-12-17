import type { FastifyInstance, FastifyRequest } from "fastify";
import { invoiceRequest, maxFee, paymentSettled, prepareRequest, reportRequest, sendRequest, type Payment } from "@frictionless/contracts";
import { transaction, type Db, type Pool } from "@frictionless/db";
import { HttpError, ids, notFound, parse, type RequireUser } from "./http.ts";
import { testnetInvoiceAmount } from "./invoice.ts";

const MAX_INVOICE_HOURS = 24 * 8;

function checkInvoice(body: { invoice: string; expiresAt: string }, amount: bigint): void {
  if (testnetInvoiceAmount(body.invoice) !== amount) throw new HttpError(422, "wrong_invoice", "That payment request isn't for this reward's amount on testnet.");
  const left = new Date(body.expiresAt).getTime() - Date.now();
  if (left < 60_000 || left > MAX_INVOICE_HOURS * 3_600_000) throw new HttpError(422, "wrong_expiry", "That payment request ends too soon or too late.");
}

/** Turns the request a tester made when they sent their work into the new reward's invoice, if it still has time left. */
export async function usePrepared(db: Db, rewardId: string): Promise<void> {
  const { rows: [reward] } = await db.query("select amount::text as amount from rewards where id = $1", [rewardId]);
  await db.query(
    `insert into invoice_attempts (reward_id, network, payment_hash, invoice, amount, max_fee, expires_at, via_node)
     select r.id, 'testnet', p.payment_hash, p.invoice, r.amount, $2, p.expires_at, p.via_node
     from rewards r join prepared_invoices p on p.attempt_id = r.attempt_id or p.follow_up_id = r.follow_up_id
     where r.id = $1 and p.expires_at > now() + interval '10 minutes' on conflict do nothing`,
    [rewardId, maxFee(BigInt(reward.amount)).toString()]);
}

// The order is always: tester's invoice (open) → researcher approves (dispatched) → confirmed (settled), by our own
// payment node if it passed the payment on, or else by the tester's wallet.
// The researcher's word alone never marks a reward as received.
export function registerPayments(app: FastifyInstance, pool: Pool, requireUser: RequireUser, requireInternal: (request: FastifyRequest) => void): void {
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

  const seen = async (db: Db, invoiceId: string | null, status: "succeeded" | "failed"): Promise<string[]> =>
    (await db.query("select source from receipt_observations where invoice_attempt_id = $1 and status = $2", [invoiceId, status])).rows.map((row) => row.source);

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
      missing: (state === "sending" || state === "sent") && (await seen(pool, live.id, "failed")).includes("recipient"),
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
      checkInvoice(body, reward.amount);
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

  app.post("/attempts/:id/payment-request", async (request): Promise<{ saved: true }> => {
    const userId = await requireUser(request);
    const { id } = ids(request, "id");
    const { kind, ...body } = parse(prepareRequest, request.body, "That payment request isn't valid.");
    return transaction(pool, async (db) => {
      // The same lock that accepting takes, so a request can't slip in unseen at that moment.
      const { rows: [work] } = await db.query(
        "select a.id, v.reward::text as amount from attempts a join study_versions v on v.id = a.version_id where a.id = $1 and a.tester_id = $2 and a.status = 'submitted' for update of a", [id, userId]);
      if (!work) throw notFound();
      const target = kind === "attempt" ? work : (await db.query("select id, reward::text as amount from follow_ups where attempt_id = $1 and reply is not null", [id])).rows[0];
      if (!target) throw notFound();
      const column = kind === "attempt" ? "attempt_id" : "follow_up_id";
      if ((await db.query(`select 1 from rewards where ${column} = $1`, [target.id])).rowCount) throw conflict("accepted", "This has already been accepted.");
      checkInvoice(body, BigInt(target.amount));
      if ((await db.query("select 1 from invoice_attempts where payment_hash = $1 union all select 1 from prepared_invoices where payment_hash = $1", [body.paymentHash])).rowCount) {
        throw conflict("hash_used", "That payment request was already used. Make a new one.");
      }
      await db.query(
        `insert into prepared_invoices (${column}, payment_hash, invoice, expires_at, via_node) values ($1, $2, $3, $4, $5)
         on conflict (${column}) do update set payment_hash = excluded.payment_hash, invoice = excluded.invoice, expires_at = excluded.expires_at, via_node = excluded.via_node, created_at = now()`,
        [target.id, body.paymentHash, body.invoice, body.expiresAt, body.viaNode]);
      return { saved: true };
    });
  });

  // For our own payment node. It passes payments on, so it knows when the tester's side has really received one.
  app.post("/internal/payments/pending", async (request): Promise<{ hashes: string[] }> => {
    requireInternal(request);
    const { rows } = await pool.query(
      "select payment_hash as hash from invoice_attempts where status = 'dispatched' and dispatched_at > now() - interval '3 days' order by dispatched_at desc limit 20");
    return { hashes: rows.map((row) => row.hash) };
  });

  app.post("/internal/payments/settled", async (request): Promise<{ ok: true }> => {
    requireInternal(request);
    const { paymentHash } = parse(paymentSettled, request.body);
    return transaction(pool, async (db) => {
      const { rows: [found] } = await db.query("select reward_id as id from invoice_attempts where payment_hash = $1", [paymentHash]);
      if (!found) throw notFound();
      await db.query("select 1 from rewards where id = $1 for update", [found.id]);
      const { rows: [invoice] } = await db.query("select id, status from invoice_attempts where payment_hash = $1", [paymentHash]);
      if (invoice.status === "settled") return { ok: true };
      if (invoice.status !== "dispatched") throw conflict("not_sent", "This payment isn't waiting to be confirmed.");
      await db.query("insert into receipt_observations (invoice_attempt_id, source, status) values ($1, 'provider', 'succeeded') on conflict do nothing", [invoice.id]);
      await db.query("update invoice_attempts set status = 'settled', closed_at = now() where id = $1", [invoice.id]);
      return { ok: true };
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
        // Before anyone has paid, the tester can simply cancel. After that only the researcher's own wallet can say it never
        // left, and not once someone has seen it arrive. Otherwise a tester could deny a payment and be paid again.
        if (live.status === "dispatched" && (reward.role === "recipient" || (await seen(db, live.id, "succeeded")).length)) return { saved: true };
        await db.query("update invoice_attempts set status = 'void', closed_at = now() where id = $1", [live.id]);
      } else if (reward.role === "recipient") {
        if (live.status === "open") await db.query("update invoice_attempts set status = 'dispatched', dispatched_at = now() where id = $1", [live.id]);
        await db.query("update invoice_attempts set status = 'settled', closed_at = now() where id = $1", [live.id]);
      }
      return { saved: true };
    });
  });
}
