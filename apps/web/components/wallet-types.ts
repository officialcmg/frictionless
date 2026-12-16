import type { FiberPaymentPreview } from "@ckb-keyway/react";
import type { Me } from "@frictionless/contracts";

export type Quote = Pick<FiberPaymentPreview, "asset" | "amount" | "fee" | "payee">;

/** The few wallet actions payments need. Every one uses the person's own KeyWay wallet, in their browser. */
export type PaymentWallet = {
  /** In shannons. `wallet` is on-chain CKB. The other two are limits of open payment channels. */
  balances: () => Promise<{ wallet: bigint; canSend: bigint; canReceive: bigint }>;
  /** Checks there's room to receive, then makes a request for exactly this amount. */
  request: (amount: bigint) => Promise<{ invoice: string; paymentHash: string; expiresAt: string }>;
  /** Reads an invoice with the person's own node, so nothing about it is taken on trust. */
  read: (invoice: string) => Promise<{ amount: bigint; paymentHash: string; testnetCkb: boolean }>;
  /** Asks `approve` with the final amount and fee. Sends only if it returns true. */
  pay: (invoice: string, maxFee: bigint, approve: (quote: Quote) => Promise<boolean>) => Promise<void>;
  /** "unknown" means this wallet has no record of it, which does not prove it wasn't sent. */
  sentStatus: (paymentHash: string) => Promise<"pending" | "succeeded" | "failed" | "unknown">;
  receivedStatus: (paymentHash: string) => Promise<"waiting" | "arriving" | "paid" | "closed">;
  /** Turns a request off. Returns true only when the wallet confirms it can never be paid. */
  cancel: (paymentHash: string) => Promise<boolean>;
};

export type WalletStep =
  | { kind: "sign-in" | "sign-out"; attempt: number }
  | { kind: "connect"; attempt: number; identity: string; done: (wallet: PaymentWallet) => void; fail: (error: Error) => void };

export type WalletProps = { step: WalletStep; onSignedIn: (me: Me) => void; onProblem: (message: string) => void };
