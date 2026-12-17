"use client";

import { Clock3, Wallet } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { TESTER_CHANNEL, type Setup } from "@frictionless/contracts";
import { api } from "./api.ts";
import { ckb, Notice } from "./ui.tsx";
import type { FundsWallet } from "./wallet-types.ts";

type Stage = "funding" | "approve";
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * Makes sure someone can be paid, as part of whatever they were already doing. Most people have nothing to do.
 * A new tester waits for the test CKB we sent when they signed in, then approves one thing in their wallet.
 */
export function useAccountSetup() {
  const [stage, setStage] = useState<Stage | null>(null);
  const left = useRef(false);
  useEffect(() => { left.current = false; return () => { left.current = true; }; }, []);

  const getReady = async (wallet: FundsWallet, need: bigint) => {
    const enough = async () => (await wallet.balances()).canReceive >= need;
    const opening = async () => (await wallet.channels()).some((c) => c.status === "opening");
    const pause = async () => { await wait(3_000); if (left.current) throw new Error("Stopped."); };
    const opened = () => api("/me/setup/opened", { kind: "receive" });
    try {
      if (await enough()) return void await opened();
      if (!(await opening())) {
        // Our payment node only answers the node named here.
        let { receive } = await api<Setup>("/me/setup", { kind: "receive", node: await wallet.nodeId() });
        while (receive.state === "waiting") {
          setStage("funding");
          await pause();
          ({ receive } = await api<Setup>("/me/setup"));
        }
        // They already have the one account we provide. Whoever asked explains that it's too full.
        if (receive.state === "opened") return;
        if (receive.state === "failed") throw new Error("We couldn't finish setting up your payment account. This is a problem on our side. Anything you've earned is still owed to you.");
        if (receive.retryAt) throw new Error(`The last try didn't finish. You can try again at ${new Date(receive.retryAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.`);
        setStage("approve");
        await wallet.openChannel(TESTER_CHANNEL);
      }
      setStage("approve");
      while (await opening()) await pause();
      await opened();
    } finally { setStage(null); }
  };
  return { stage, getReady };
}

export const SetupProgress = ({ stage, then }: { stage: Stage; then: string }) => stage === "funding" ? (
  <Notice label="Getting you ready" title="Adding test CKB to your account." text={`It covers the network’s costs, so you pay nothing. This takes a minute or two, then ${then}.`} icon={Clock3} />
) : (
  <Notice label="Getting you ready" title="Approve it in your wallet." icon={Wallet}
    text={`This opens the account your rewards arrive in. ${ckb(TESTER_CHANNEL.toString())} test CKB moves into it and 62 is kept as a safety reserve, all from what we sent you. You only do this once. After you approve it takes about a minute, then ${then}.`} />
);
