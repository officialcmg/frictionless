import { z } from "zod";

export const SHANNONS_PER_CKB = 100_000_000n;
const ckb = z.number().int().min(0).max(999_999);

/** An unfinished study. Amounts are whole test CKB. Anything may still be empty. */
export const studyDraft = z.strictObject({
  name: z.string().max(120),
  product: z.string().max(120),
  targetUrl: z.string().max(2048),
  task: z.string().max(2000),
  learningGoal: z.string().max(2000),
  imageId: z.uuid().nullable(),
  access: z.enum(["public", "unlisted"]),
  device: z.enum(["desktop", "mobile", "any"]),
  minutes: z.number().int().min(0).max(999),
  experience: z.string().max(200),
  slots: z.number().int().min(0).max(999),
  reward: ckb,
  followUpReward: ckb,
  followUpLimit: z.number().int().min(0).max(999),
});
export type StudyDraft = z.infer<typeof studyDraft>;

export const emptyDraft: StudyDraft = {
  name: "", product: "", targetUrl: "", task: "", learningGoal: "", imageId: null, access: "unlisted",
  device: "desktop", minutes: 5, experience: "", slots: 5, reward: 300, followUpReward: 100, followUpLimit: 2,
};

export type Budget = { attempts: number; followUps: number; fees: number; total: number };

/**
 * The most a study can cost, in CKB. Fees allow 0.1%, Fiber's default rate for one forwarding node,
 * rounded up to a whole CKB. It is a spending limit, not a quote: real fees are shown before each payment.
 */
export function budget(draft: Pick<StudyDraft, "slots" | "reward" | "followUpReward" | "followUpLimit">): Budget {
  const attempts = draft.slots * draft.reward;
  const followUps = draft.followUpLimit * draft.followUpReward;
  const fees = Math.max(1, Math.ceil((attempts + followUps) / 1000));
  return { attempts, followUps, fees, total: attempts + followUps + fees };
}

/** A public https page. Addresses that could reach a private network, or carry a login, are refused. */
export function isSafeTarget(value: string): boolean {
  let url: URL;
  try { url = new URL(value); } catch { return false; }
  return url.protocol === "https:" && !url.username && !url.password && !url.port
    && /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z][a-z0-9-]+$/i.test(url.hostname)
    && !/\.(local|internal|localhost|test|invalid|example|onion)$/i.test(url.hostname);
}

export type DraftProblems = Partial<Record<keyof StudyDraft, string>>;

/** What still stops this draft from being published. Used by the form and checked again by the server. */
export function draftProblems(draft: StudyDraft): DraftProblems {
  const problems: DraftProblems = {};
  const need = (field: "name" | "product" | "task", message: string) => { if (!draft[field].trim()) problems[field] = message; };
  need("name", "Give your study a name.");
  need("product", "Add the product people will try.");
  need("task", "Describe what people should try to do.");
  if (draft.targetUrl.trim() && !isSafeTarget(draft.targetUrl.trim())) problems.targetUrl = "Use a public link that starts with https://";
  if (!draft.imageId) problems.imageId = "Upload a screenshot of the screen you want to ask about.";
  if (draft.minutes < 1 || draft.minutes > 60) problems.minutes = "Choose between 1 and 60 minutes.";
  if (draft.slots < 1 || draft.slots > 100) problems.slots = "Choose between 1 and 100 people.";
  if (draft.reward < 1) problems.reward = "Set a reward of at least 1 CKB.";
  if (draft.followUpLimit > draft.slots) problems.followUpLimit = "Allow at most one follow-up per participant.";
  else if (draft.followUpLimit > 0 && draft.followUpReward < 1) problems.followUpReward = "Set a follow-up reward, or set the limit to 0.";
  return problems;
}

const text = (max: number, message: string) => z.string().trim().min(1, message).max(max, `Keep this under ${max.toLocaleString("en-US")} characters.`);
const pin = z.strictObject({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) });
export type Pin = z.infer<typeof pin>;

export const saveDraftRequest = z.strictObject({ draft: studyDraft, revision: z.number().int().min(0) });
export const publishRequest = z.strictObject({ revision: z.number().int().min(0) });
export const claimRequest = z.strictObject({
  newToProduct: z.literal(true, "This study needs people who are new to the product."),
  agree: z.literal(true, "You need to agree to share your responses to take part."),
});
export const predictionRequest = z.strictObject({ prediction: text(4000, "Write what you expect before you continue.") });
export const submitRequest = z.strictObject({
  outcome: z.enum(["finished", "stopped"], "Choose whether you finished or got stuck."),
  explanation: text(4000, "Tell us what happened."),
  pin: pin.nullable(),
  pinDescription: text(1000, "Describe what influenced your decision."),
});
export const clarifyRequest = z.strictObject({
  reason: z.enum(["pin", "explanation", "other"]),
  note: text(1000, "Tell the tester what's missing."),
});
export const clarifyReplyRequest = z.strictObject({ reply: text(4000, "Write a reply before you send it."), pin: pin.nullable() });
export const findingRequest = z.strictObject({
  title: text(200, "Name the issue."),
  suggestion: z.string().trim().max(1000),
  attemptIds: z.array(z.uuid()).min(1, "Choose at least one attempt that shows this.").max(100),
});

export const followUpRequest = z.strictObject({ question: text(1000, "Write your question.") });
export const followUpReplyRequest = z.union([z.strictObject({ reply: text(4000, "Write a reply before you send it.") }), z.strictObject({ decline: z.literal(true) })]);
export const nameRequest = z.strictObject({ name: text(32, "Write a name, or cancel.") });

// Amounts below are shannons, as decimal strings.
export type StudySummary = {
  id: string; name: string; product: string; status: "draft" | "open" | "closed";
  submitted: number; slots: number; awaitingReview: number; updatedAt: string;
};
export type Study = {
  id: string; status: "draft" | "open" | "closed"; revision: number; draft: StudyDraft; maxSpend: string | null;
  submitted: number; inProgress: number; awaitingReview: number; invitePath: string | null; reportPath: string | null;
};
export type Listing = {
  id: string; name: string; product: string; task: string; minutes: number; device: StudyDraft["device"]; reward: string; full: boolean;
};
export type Invitation = {
  id: string; name: string; product: string; task: string; targetHost: string | null; minutes: number;
  device: StudyDraft["device"]; experience: string; reward: string; followUpReward: string | null;
  state: "open" | "full" | "closed"; isOwner: boolean; attempt: { id: string; status: AttemptStatus } | null;
};
/** One optional, separately paid question. Saying no never affects the first reward. */
export type FollowUp = {
  id: string; question: string; reward: string; reply: string | null;
  state: "asked" | "declined" | "replied"; rewardId: string | null; rewardState: RewardState | null;
};
export type AttemptStatus = "held" | "working" | "submitted" | "expired";
export type RewardState = "in_review" | "needs_reply" | "owed" | "ready" | "sending" | "received";
export type Attempt = {
  id: string; status: AttemptStatus; studyName: string; product: string; task: string; targetUrl: string | null;
  imageId: string; reward: string; prediction: string | null; rewardState: RewardState | null; rewardId: string | null;
  clarification: { id: string; reason: "pin" | "explanation" | "other"; note: string } | null;
  followUp: FollowUp | null;
  /** Whether a payment request is already waiting for each reward that hasn't been accepted yet. */
  prepared: { attempt: boolean; followUp: boolean };
};
/** Shown to researchers: the tester's own display name, or null to show their number. */
export type Response = {
  id: string; number: number; name: string | null; outcome: "finished" | "stopped"; pinDescription: string; submittedAt: string; rewardState: RewardState; rewardId: string | null;
};
/** A row in the list of responses. `extra` is an answered follow-up, which has its own reward. */
export type ResponseRow = Response & { extra: { amount: string; state: RewardState } | null };
export type ResponseDetail = Response & {
  imageId: string; prediction: string; explanation: string; pin: Pin | null; reward: string;
  clarifications: { id: string; reason: string; note: string; reply: string | null; pin: Pin | null }[];
  followUp: FollowUp | null; followUpReward: string; followUpsLeft: number;
};
export type Finding = {
  id: string; title: string; suggestion: string;
  attempts: { id: string; number: number; name: string | null; pin: Pin | null; prediction: string }[];
};
export type Report = { submitted: number; finished: number; stopped: number; imageId: string; findings: Finding[] };
export type Earnings = {
  inReview: string; owed: string; received: string;
  rewards: { attemptId: string; kind: "attempt" | "follow_up"; studyName: string; product: string; amount: string; state: RewardState }[];
  /** Questions waiting for an answer. Nothing is owed for these yet. */
  questions: { attemptId: string; studyName: string; amount: string }[];
};
export type Spending = {
  paid: string; needsApproval: string;
  studies: { id: string; name: string; paidCount: number; awaiting: number; paid: string }[];
};
/** What anyone with a report link can see: totals and the owner's own wording. No names, quotes, images or amounts. */
export type PublicReport = {
  studyName: string; product: string; submitted: number; finished: number; stopped: number;
  findings: { title: string; suggestion: string; count: number }[];
};
