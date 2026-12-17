import { z } from "zod";

/** The most a payment may cost in fees: 0.1% of the reward, Fiber's default rate for one forwarding node. */
export const maxFee = (shannons: bigint): bigint => (shannons + 999n) / 1000n;

const hash = z.string().regex(/^0x[0-9a-f]{64}$/);
const amount = z.string().regex(/^\d{1,18}$/);

export const invoiceRequest = z.strictObject({
  invoice: z.string().min(20).max(4096), paymentHash: hash, expiresAt: z.iso.datetime(),
  /** The payment node this tester is connected to. Their own channel stays private. */
  viaNode: z.string().regex(/^0x0[23][0-9a-f]{64}$/).nullable(),
});
/** Made ahead of time, right after the work is sent in. */
export const prepareRequest = invoiceRequest.extend({ kind: z.enum(["attempt", "follow_up"]) });
export const sendRequest = z.strictObject({ paymentHash: hash, fee: amount });
export const reportRequest = z.strictObject({ paymentHash: hash, status: z.enum(["succeeded", "failed"]) });

/**
 * needs_invoice: the tester has to get ready first, or their request ran out.
 * ready: the researcher can pay.
 * sending: money may have left. Nothing can be paid again until this is settled or proven impossible.
 * sent: the researcher's wallet says it went through. The tester hasn't confirmed yet.
 * received: the payment node that passed it on, or the tester's own wallet, confirmed it.
 */
export type PaymentState = "needs_invoice" | "ready" | "sending" | "sent" | "received";

/** Amounts are shannons, as decimal strings. */
export type Payment = {
  rewardId: string; role: "payer" | "recipient"; state: PaymentState; amount: string; maxFee: string;
  studyName: string; participant: number; name: string | null; invoice: string | null; paymentHash: string | null;
  /** The tester says it never arrived. It can be paid again only after the researcher's wallet agrees it never left. */
  missing: boolean;
  /** The node to pay through. Only sent to the payer. */
  viaNode: string | null;
};
