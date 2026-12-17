import { z } from "zod";

const nodeId = z.string().regex(/^0x0[23][0-9a-f]{64}$/);
const txHash = z.string().regex(/^0x[0-9a-f]{64}$/);
const hexId = z.string().regex(/^0x[0-9a-f]{64}$/);

/** What a new tester needs: 100 for their side of the channel, 62 in reserve, 61 for change, and fees. */
export const GRANT = 22_500_000_000n;
/** What a tester puts into their channel. Fiber's minimum. */
export const TESTER_CHANNEL = 10_000_000_000n;
/** What our node adds: 500 a tester can receive, plus its own 100 reserve. */
export const RECEIVE_FUNDING = 60_000_000_000n;
/** For a researcher's channel our node only needs its own reserve. */
export const PAY_FUNDING = 10_000_000_000n;

export const setupRequest = z.strictObject({ kind: z.enum(["receive", "pay"]), node: nodeId });

/** waiting: our test CKB is on its way. open: they can open their channel now. opened: it's ready. failed: we have to look at it. */
export type SetupState = "none" | "waiting" | "open" | "opened" | "failed";
/** `retryAt` is set while an unfinished channel is still timing out. Our node won't accept another before then. */
export type SetupStep = { state: SetupState; retryAt: string | null };
export type Setup = { receive: SetupStep; pay: SetupStep };

// Between our own services only.
export const channelCheck = z.strictObject({ node: nodeId, temporaryId: hexId, fundingAmount: z.string().regex(/^\d{1,18}$/) });
export const channelAccepted = z.strictObject({ node: nodeId, temporaryId: hexId, channelId: hexId });
export const channelEnded = z.strictObject({ node: nodeId, temporaryId: hexId });
/** The same two facts name a channel that was funded, and later one that was closed. */
export const channelChanged = channelEnded;
export const grantSigned = z.strictObject({ txHash, rawTx: z.string().min(2).max(20_000) });
export const grantConfirmed = z.strictObject({ txHash });
export const grantFailed = z.strictObject({ reason: z.string().max(500) });
export const paymentSettled = z.strictObject({ paymentHash: txHash });
export type GrantLease = { id: string; address: string; amount: string; rawTx: string | null; txHash: string | null };
