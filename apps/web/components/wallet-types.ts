import type { FiberPaymentPreview } from "@ckb-keyway/react";
import type { Me } from "@frictionless/contracts";

export type Quote = Pick<FiberPaymentPreview, "asset" | "amount" | "fee" | "payee">;

/** The few wallet actions payments need. Every one uses the person's own KeyWay wallet, in their browser. */
export type PaymentWallet = {
  /** In shannons. `wallet` is on-chain CKB. The other two are limits of open payment channels. */
  balances: () => Promise<{ wallet: bigint; canSend: bigint; canReceive: bigint }>;
  /** Checks there's room to receive, then makes a request for exactly this amount. */
  request: (amount: bigint) => Promise<{ invoice: string; paymentHash: string; expiresAt: string; viaNode: string | null }>;
  /** Reads an invoice with the person's own node, so nothing about it is taken on trust. */
  read: (invoice: string) => Promise<{ amount: bigint; paymentHash: string; testnetCkb: boolean }>;
  /** Sends through `viaNode` when there is one. Asks `approve` with the final amount and fee. Sends only if it returns true. */
  pay: (invoice: string, maxFee: bigint, viaNode: string | null, approve: (quote: Quote) => Promise<boolean>) => Promise<void>;
  /** "unknown" means this wallet has no record of it, which does not prove it wasn't sent. */
  sentStatus: (paymentHash: string) => Promise<"pending" | "succeeded" | "failed" | "unknown">;
  receivedStatus: (paymentHash: string) => Promise<"waiting" | "arriving" | "paid" | "closed">;
  /** Turns a request off. Returns true only when the wallet confirms it can never be paid. */
  cancel: (paymentHash: string) => Promise<boolean>;
};

export type Channel = { id: string; status: "opening" | "ready" | "closing"; canSend: bigint; canReceive: bigint };

/** Moving CKB in and out. KeyWay shows its own confirmation, with the real fee, before anything is signed. */
export type FundsWallet = PaymentWallet & {
  address: () => Promise<string>;
  /** This person's own Fiber node. */
  nodeId: () => Promise<string>;
  channels: () => Promise<Channel[]>;
  /** Moves wallet CKB into a new payment channel. `reserveMissing` means it opened, but its safety reserve didn't arrive. */
  openChannel: (amount: bigint) => Promise<{ reserveMissing: boolean }>;
  closeChannel: (id: string) => Promise<void>;
  withdraw: (to: string, amount: bigint) => Promise<{ transaction: string }>;
};

export type WalletStep =
  | { kind: "sign-in" | "sign-out"; attempt: number }
  | { kind: "connect"; attempt: number; identity: string; /** Give up instead of showing a sign-in window. */ quiet: boolean; done: (wallet: FundsWallet) => void; fail: (error: Error) => void };

export type WalletProps = { step: WalletStep; onSignedIn: (me: Me) => void; onProblem: (message: string) => void };
