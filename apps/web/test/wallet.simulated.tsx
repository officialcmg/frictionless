"use client";

// Stands in for the KeyWay wallet in browser tests. Only a build made with WALLET_MODE=simulated can include it.
import { useEffect } from "react";
import type { Channel, FundsWallet, WalletProps } from "../components/wallet-types.ts";

const ledger = process.env.NEXT_PUBLIC_TEST_LEDGER!;
const ask = async (path: string, body: object) => {
  const response = await fetch(ledger + path, { method: "POST", body: JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
};

let channel: Channel | null = null;
const testNode = `0x02${[...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
const testAddress = "ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqexampleonly";

const wallet: FundsWallet = {
  address: async () => testAddress,
  nodeId: async () => testNode,
  channels: async () => (channel ? [channel] : []),
  async openChannel(amount) {
    if (amount > 150_000_000_000n) throw new Error("You don't have enough CKB in your wallet.");
    await ask("/open", { node: testNode, amount: amount.toString() });
    channel = { id: "0x1", status: "opening", canSend: amount === 10_000_000_000n ? 0n : amount, canReceive: amount === 10_000_000_000n ? 50_000_000_000n : 0n };
    setTimeout(() => { if (channel) channel = { ...channel, status: "ready" }; }, amount === 10_000_000_000n ? 5000 : 1500);
    if ((await ask("/lostreply", {})).lost) await new Promise(() => {});
    return { reserveMissing: amount === 777_00000000n };
  },
  closeChannel: async () => { channel = null; },
  async withdraw(to) { if (!to.startsWith("ckt1")) throw new Error("That isn't a testnet CKB address. It should start with ckt1."); return { transaction: "0x4c17" }; },
  balances: async () => ({ wallet: 150_000_000_000n, canSend: 80_300_000_000n, canReceive: channel?.status === "ready" && channel.canReceive ? channel.canReceive : BigInt((await ask("/room", {})).room) }),
  request: (amount) => ask("/request", { amount: amount.toString() }),
  async read(invoice) { const r = await ask("/read", { invoice }); return { ...r, amount: BigInt(r.amount) }; },
  async pay(invoice, maxFee, viaNode, approve) {
    const quote = await ask("/quote", { invoice, maxFee: maxFee.toString(), viaNode });
    if (!(await approve(quote))) throw new Error("The payment was not approved");
    await ask("/pay", { invoice });
  },
  sentStatus: async (paymentHash) => (await ask("/sent", { paymentHash })).status,
  receivedStatus: async (paymentHash) => (await ask("/received", { paymentHash })).status,
  cancel: async (paymentHash) => (await ask("/cancel", { paymentHash })).closed,
};

export default function SimulatedWallet({ step }: WalletProps) {
  useEffect(() => {
    if (step.kind !== "connect") return;
    // Most tests press the buttons themselves, so they turn off what happens without asking.
    if (step.quiet && localStorage.getItem("test-quiet") === "off") step.fail(new Error("Your wallet is signed out."));
    else step.done(wallet);
  }, [step]);
  return null;
}
