/** Text the user sees and signs. The server stores and verifies these exact bytes. */
export type ChallengeFields = {
  origin: string;
  appId: string;
  nonce: string;
  issuedAt: string;
  expiresAt: string;
};

export function challengeMessage(fields: ChallengeFields): string {
  return [
    "Sign in to Frictionless",
    "",
    "This confirms the account is yours. It does not send CKB or approve a payment.",
    "",
    `Site: ${fields.origin}`,
    `App: ${fields.appId}`,
    "Purpose: sign-in",
    `Nonce: ${fields.nonce}`,
    `Issued: ${fields.issuedAt}`,
    `Expires: ${fields.expiresAt}`,
  ].join("\n");
}

export type ChallengeResponse = { nonce: string; message: string; expiresAt: string };

export type VerifyRequest = {
  nonce: string;
  signature: { signature: string; identity: string; signType: string };
};

/** `identity` is the person's own wallet key, so the page can tell if a different wallet is open. */
export type Me = { user: { id: string; identity: string; name: string | null; payments: boolean; /** Whether automatic payment setup is on for them. */ setup: boolean } | null };

export type ErrorResponse = { error: { code: string; message: string } };
export * from "./study.ts";
export * from "./payment.ts";
export * from "./setup.ts";
