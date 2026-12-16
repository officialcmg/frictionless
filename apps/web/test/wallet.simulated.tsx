"use client";

// Stands in for the KeyWay wallet in browser tests. Only a build made with WALLET_MODE=simulated can include it.
import { useEffect } from "react";
import type { PaymentWallet, WalletProps } from "../components/wallet-types.ts";

const ledger = process.env.NEXT_PUBLIC_TEST_LEDGER!;
const ask = async (path: string, body: object) => {
  const response = await fetch(ledger + path, { method: "POST", body: JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
};

const wallet: PaymentWallet = {
  balances: async () => ({ wallet: 150_000_000_000n, canSend: 80_300_000_000n, canReceive: 45_000_000_000n }),
  request: (amount) => ask("/request", { amount: amount.toString() }),
  async read(invoice) { const r = await ask("/read", { invoice }); return { ...r, amount: BigInt(r.amount) }; },
  async pay(invoice, maxFee, approve) {
    const quote = await ask("/quote", { invoice, maxFee: maxFee.toString() });
    if (!(await approve(quote))) throw new Error("The payment was not approved");
    await ask("/pay", { invoice });
  },
  sentStatus: async (paymentHash) => (await ask("/sent", { paymentHash })).status,
  receivedStatus: async (paymentHash) => (await ask("/received", { paymentHash })).status,
  cancel: async (paymentHash) => (await ask("/cancel", { paymentHash })).closed,
};

export default function SimulatedWallet({ step }: WalletProps) {
  useEffect(() => { if (step.kind === "connect") step.done(wallet); }, [step]);
  return null;
}
