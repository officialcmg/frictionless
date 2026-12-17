"use client";

import { ArrowRight, Check, Clock3, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { GRANT, SHANNONS_PER_CKB, TESTER_CHANNEL, type Setup } from "@frictionless/contracts";
import { api } from "../api.ts";
import { useSession } from "../session.tsx";
import { Back, ckb, ErrorText, Go, Line, Loader, Notice, Row, Shell, SignInNotice, Loading, TestnetNote, Title, useAction, useData } from "../ui.tsx";
import type { FundsWallet } from "../wallet-types.ts";

const RESERVE = 62n * SHANNONS_PER_CKB;
const amount = (value: bigint) => `${ckb(value.toString())} test CKB`;

/** Takes a new tester from an empty wallet to being able to receive rewards. We supply the test CKB. */
export function ReceiveSetup({ next }: { next?: string | undefined }) {
  const { user } = useSession();
  return (
    <Shell section="payments" width="mini moneyPage">
      {user === undefined ? <Loading /> : !user ? <SignInNotice /> : !user.setup ? (
        <Notice label="Payments" title="Not switched on yet." text="We’re still testing payments. You’ll be able to set up your account here once they’re ready." icon={Clock3}><Go href="/payments">Back to payments</Go></Notice>
      ) : <Steps next={next} />}
    </Shell>
  );
}

function Steps({ next }: { next: string | undefined }) {
  const setup = useData<Setup>("/me/setup");
  const { connect, cancelConnect } = useSession();
  const { busy, error, run } = useAction();
  const [wallet, setWallet] = useState<FundsWallet | null>(null);
  const [room, setRoom] = useState<bigint | null>(null);
  const [opening, setOpening] = useState(false);
  const { reload } = setup;
  const state = setup.data?.receive.state;

  /** What the wallet itself says. Returns true when there's nothing left to ask for. */
  const look = async (from: FundsWallet) => {
    const channels = await from.channels();
    const ready = channels.filter((c) => c.status === "ready").reduce((most, c) => (c.canReceive > most ? c.canReceive : most), 0n);
    if (ready > 0n) {
      await api("/me/setup/opened", { kind: "receive" });
      setRoom(ready);
      return true;
    }
    const pending = channels.some((c) => c.status === "opening");
    setOpening(pending);
    return pending;
  };

  // Our test CKB arrives without the wallet's help, so this only asks our own server.
  useEffect(() => {
    if (state !== "waiting") return;
    const timer = setInterval(() => void reload(), 4_000);
    return () => clearInterval(timer);
  }, [state, reload]);
  useEffect(() => {
    if (!opening || !wallet || room !== null) return;
    const timer = setInterval(() => { look(wallet).catch(() => {}); }, 4_000);
    return () => clearInterval(timer);
  });

  const start = () => run(async () => {
    const opened = await connect();
    setWallet(opened);
    if (await look(opened)) return;
    await api("/me/setup", { kind: "receive", node: await opened.nodeId() });
    await reload();
  });
  const open = () => run(async () => {
    const opened = await connect();
    setWallet(opened);
    if (await look(opened)) return;
    // The server only lets the node named here connect to ours.
    await api("/me/setup", { kind: "receive", node: await opened.nodeId() });
    try {
      await opened.openChannel(TESTER_CHANNEL);
      setOpening(true);
      await look(opened);
    } finally { await reload(); }
  });
  const button = (label: string, action: () => void, disabled = false) => (
    <>
      <button className="btn primary" disabled={busy || disabled} onClick={action}>{busy ? "Waiting for your wallet…" : label}{!busy && <ArrowRight aria-hidden="true" />}</button>
      {busy && !wallet && <button className="btn ghost" onClick={cancelConnect}>Cancel</button>}
      <ErrorText>{error}</ErrorText>
    </>
  );

  if (room !== null) return (
    <Notice label="Account ready" title="You can be paid." text={`You can receive up to ${amount(room)} in rewards. You won’t need to do this again.`} icon={Check}>
      {next ? <Go href={next}>Continue</Go> : <Go href="/explore">Explore tests</Go>}<Link className="btn" href="/payments">View payments</Link>
    </Notice>
  );
  if (opening) return (
    <Notice label="Step 2 of 2" title="Opening your account" text="The network is confirming it. This usually takes about a minute and a half, and this page updates by itself." icon={Clock3}><ErrorText>{error}</ErrorText></Notice>
  );
  return (
    <Loader state={setup}>{({ receive }) => {
      if (receive.state === "failed") return (
        <Notice label="Needs attention" title="We couldn’t finish setting up." text="This is a problem on our side, and we need to look at it. Any reward you’ve earned is still owed to you." icon={TriangleAlert}><Go href="/payments">View payments</Go></Notice>
      );
      if (receive.state === "waiting") return (
        <Notice label="Step 1 of 2" title="Your test CKB is on its way." text={`We’re sending ${amount(GRANT)} to your wallet. It usually takes a minute or two. You can leave this page and come back.`} icon={Clock3} />
      );
      const retry = receive.retryAt && Date.parse(receive.retryAt) > Date.now() ? new Date(receive.retryAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : null;
      return (
        <>
          <Back href={next ?? "/payments"}>{next ? "Back" : "Payments"}</Back>
          {receive.state === "none" ? (
            <>
              <Title sub="Takes about three minutes, once. You don’t need any money.">Get set up to be paid</Title>
              <div className="card stack pad">
                <p><b>1. We send you {amount(GRANT)}.</b> It covers the cost of opening an account on the test network.</p>
                <p><b>2. You open your payment account.</b> You approve it in your wallet. After that, rewards arrive in seconds.</p>
                <Line />
                {button("Get set up", start)}
              </div>
            </>
          ) : receive.state === "opened" ? (
            <>
              <Title sub="Your account is already set up.">Check your account</Title>
              <div className="card stack pad"><p>Open your wallet to see how much you can receive.</p>{button("Open wallet", start)}</div>
            </>
          ) : (
            <>
              <Title sub="Your test CKB has arrived. One approval left.">Open your payment account</Title>
              <div className="card stack pad">
                <Row label="Moves into your account">{amount(TESTER_CHANNEL)}</Row>
                <Row label="Kept as a safety reserve">{amount(RESERVE)}</Row>
                <details><summary>What is the reserve for?</summary><p>It covers the cost of recovering your funds if the account closes unexpectedly. It stays yours.</p></details>
                <p>Your wallet shows the exact amounts and the network fee before you approve.</p>
                {retry && <p role="status">The last try didn’t finish. You can try again at {retry}.</p>}
                {button("Open my account", open, Boolean(retry))}
                {retry && <button className="btn ghost" onClick={reload}>Check again</button>}
              </div>
            </>
          )}
          <TestnetNote />
        </>
      );
    }}</Loader>
  );
}
