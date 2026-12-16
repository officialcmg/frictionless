"use client";

import { KeyWayProvider, friendlyKeyWayError, useCkbWallet, useFiber, useKeyWay, type FiberPaymentPreview } from "@ckb-keyway/react";
import { useCallback, useEffect, useRef } from "react";
import type { ChallengeResponse, Me } from "@frictionless/contracts";
import { api } from "./api.ts";
import type { PaymentWallet, Quote, WalletProps } from "./wallet-types.ts";

type Approve = (quote: Quote) => Promise<boolean>;
const friendly = (problem: unknown, fallback: string) => friendlyKeyWayError(problem instanceof Error ? problem.message : fallback);
const toHex = (value: bigint): `0x${string}` => `0x${value.toString(16)}`;
const DAY_SECONDS = 86_400;

export default function Wallet(props: WalletProps) {
  // KeyWay shows no payment dialog of its own. Only a payment someone is approving right now can pass.
  const approve = useRef<Approve | null>(null);
  const approvePayment = useCallback(async (preview: FiberPaymentPreview) => (approve.current ? approve.current(preview) : false), []);
  return (
    <KeyWayProvider appId={process.env.NEXT_PUBLIC_KEYWAY_APP_ID!} appName="Frictionless" theme="light" approveFiberPayment={approvePayment}>
      <Steps {...props} approve={approve} />
    </KeyWayProvider>
  );
}

function Steps({ step, onSignedIn, onProblem, approve }: WalletProps & { approve: { current: Approve | null } }) {
  const { ready, authenticated, login, logout } = useKeyWay();
  const ckbWallet = useCkbWallet();
  const { signer, status, error, publicKey } = ckbWallet;
  const fiber = useFiber();
  const latest = useRef(fiber);
  latest.current = fiber;
  const latestWallet = useRef(ckbWallet);
  latestWallet.current = ckbWallet;
  const opened = useRef(0);
  const finished = useRef(0);
  const started = useRef(0);

  useEffect(() => {
    if (!ready || finished.current === step.attempt) return;

    if (step.kind === "sign-out") {
      finished.current = step.attempt;
      if (authenticated) logout().catch(() => onProblem("You're signed out of Frictionless, but your wallet is still signed in. Please try again."));
      return;
    }

    if (!authenticated) {
      if (opened.current !== step.attempt) {
        opened.current = step.attempt;
        login();
      }
      return;
    }

    const stop = (message: string) => {
      finished.current = step.attempt;
      if (step.kind === "connect") step.fail(new Error(message));
      else onProblem(message);
    };
    if (status === "error") return stop(friendlyKeyWayError(error?.message ?? "Your wallet didn't load."));
    if (!signer) return;

    if (step.kind === "connect") {
      if (!publicKey) return;
      if (publicKey.toLowerCase() !== step.identity) return stop("Your wallet is signed in with a different email. Sign out, then sign in again.");
      if (fiber.status === "running" && fiber.node) {
        finished.current = step.attempt;
        step.done(paymentWallet(latest, latestWallet, approve));
      } else if (fiber.status !== "starting" && started.current !== step.attempt) {
        started.current = step.attempt;
        fiber.start().catch((problem: unknown) => stop(friendly(problem, "Your payment account didn't start. Please try again.")));
      }
      return;
    }

    finished.current = step.attempt;
    (async () => {
      const challenge = await api<ChallengeResponse>("/auth/challenge", {});
      const { signature, identity, signType } = await signer.signMessage(challenge.message);
      onSignedIn(await api<Me>("/auth/verify", { nonce: challenge.nonce, signature: { signature, identity, signType } }));
    })().catch((problem: unknown) => onProblem(friendly(problem, "We couldn't sign you in. Please try again.")));
  }, [ready, authenticated, signer, publicKey, status, error, fiber, step, login, logout, onSignedIn, onProblem, approve]);

  return null;
}

function paymentWallet(fiber: { current: ReturnType<typeof useFiber> }, ckbWallet: { current: ReturnType<typeof useCkbWallet> }, approve: { current: Approve | null }): PaymentWallet {
  const node = () => {
    if (!fiber.current.node) throw new Error("Your payment account stopped. Please try again.");
    return fiber.current.node;
  };
  const readyChannels = async () => (await fiber.current.refreshChannels()).filter((c) => c.status === "ready" && c.asset.kind === "ckb");
  const wallet: PaymentWallet = {
    async balances() {
      const [onChain, channels] = await Promise.all([ckbWallet.current.refreshBalance(), readyChannels()]);
      return { wallet: onChain, canSend: channels.reduce((sum, c) => sum + c.canSend, 0n), canReceive: channels.reduce((most, c) => (c.canReceive > most ? c.canReceive : most), 0n) };
    },
    async request(amount) {
      const room = (await readyChannels()).some((c) => c.canReceive >= amount);
      if (!room) throw new Error("Your account isn't ready to receive this reward yet. It's still owed to you. Adding money to your wallet won't fix this.");
      const created = await fiber.current.createInvoice({ amount: toHex(amount), expiry: toHex(BigInt(DAY_SECONDS)), description: "Frictionless reward" });
      // A little short of the real end, so nobody starts paying a request that's about to run out.
      return { invoice: created.invoice_address, paymentHash: created.invoice.data.payment_hash, expiresAt: new Date(Date.now() + (DAY_SECONDS - 600) * 1000).toISOString() };
    },
    async read(invoice) {
      const { invoice: parsed } = await fiber.current.parseInvoice({ invoice });
      return {
        amount: BigInt(parsed.amount ?? "0x0"), paymentHash: parsed.data.payment_hash,
        testnetCkb: parsed.currency === "Fibt" && !parsed.data.attrs.some((attribute) => "udt_script" in attribute),
      };
    },
    async pay(invoice, maxFee, ask) {
      const limit = { max_fee_amount: toHex(maxFee) };
      const estimate = await fiber.current.estimatePayment({ invoice, ...limit });
      if (!estimate.routable) throw new Error(friendlyKeyWayError(estimate.error.message));
      approve.current = ask;
      try { await fiber.current.payInvoice(invoice, limit); } finally { approve.current = null; }
    },
    async sentStatus(paymentHash) {
      try {
        const { status } = await node().getPayment({ payment_hash: paymentHash as `0x${string}` });
        return status === "Success" ? "succeeded" : status === "Failed" ? "failed" : "pending";
      } catch { return "unknown"; }
    },
    async receivedStatus(paymentHash) {
      const { status } = await fiber.current.getInvoice({ payment_hash: paymentHash as `0x${string}` });
      return status === "Paid" ? "paid" : status === "Received" ? "arriving" : status === "Open" ? "waiting" : "closed";
    },
    async cancel(paymentHash) {
      if (await wallet.receivedStatus(paymentHash) === "waiting") await node().cancelInvoice({ payment_hash: paymentHash as `0x${string}` });
      return await wallet.receivedStatus(paymentHash) === "closed";
    },
  };
  return wallet;
}
