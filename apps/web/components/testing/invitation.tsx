"use client";

import { ArrowLeft, ArrowRight, Lock, Users, Wallet, WifiOff } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Invitation as Data } from "@frictionless/contracts";
import { api } from "../api.ts";
import { useSession } from "../session.tsx";
import { ckb, deviceName, ErrorText, Go, Line, Loader, Notice, Row, Shell, TestnetNote, Title, useAction, useData } from "../ui.tsx";

const explore = <Link className="btn primary" href="/explore"><ArrowLeft aria-hidden="true" />Back to tests</Link>;

export function Invitation({ path }: { path: string }) {
  const invitation = useData<Data>(path);
  return (
    <Shell section="explore" width="mini">
      <Loader state={invitation}>{(study) => {
        const { attempt } = study;
        if (attempt && attempt.status !== "expired") return (
          <Notice label={study.name} title={attempt.status === "submitted" ? "You’ve already taken part." : "You’ve started this test."} icon={Users}
            text={attempt.status === "submitted" ? "Thanks for your feedback. Each person can take part once." : "Your place is held. Carry on where you left off."}>
            <Go href={`/attempts/${attempt.id}`}>{attempt.status === "submitted" ? "View your attempt" : "Continue test"}</Go>
          </Notice>
        );
        if (study.state === "closed") return <Notice label="Closed" title="This study is closed." text="The team isn’t taking new attempts. You can still try another product." icon={Lock}>{explore}</Notice>;
        if (study.state === "full" && !study.isOwner) return <Notice label="All places taken" title="This study is full." text="The team has enough attempts for this round. You can still try another product." icon={Users}>{explore}</Notice>;
        return <Intro study={study} path={path} reload={invitation.reload} />;
      }}</Loader>
    </Shell>
  );
}

function Intro({ study, path, reload }: { study: Data; path: string; reload: () => Promise<void> }) {
  const { user, signIn, opening } = useSession();
  const router = useRouter();
  const { busy, error, run } = useAction();
  const [isNew, setNew] = useState(false);
  const [agree, setAgree] = useState(false);
  const { connect, cancelConnect } = useSession();
  const [room, setRoom] = useState<bigint | null>(null);
  const need = BigInt(study.reward) + BigInt(study.followUpReward ?? 0);
  const claim = () => run(async () => {
    try {
      const { attemptId } = await api<{ attemptId: string }>(`${path}/claim`, { newToProduct: isNew, agree });
      router.push(`/attempts/${attemptId}`);
    } catch (problem) { await reload(); throw problem; }
  });
  const checkRoom = () => run(async () => setRoom((await (await connect()).balances()).canReceive));
  if (room !== null && room < need) return (
    <Notice label="Payment setup" title={user?.setup && room === 0n ? "Get set up to be paid first." : "We can’t deliver your reward yet."} icon={user?.setup && room === 0n ? Wallet : WifiOff}
      text={user?.setup && room === 0n ? `You need a payment account before you start, so your ${ckb(need.toString())} test CKB can reach you. It takes about three minutes and costs you nothing. Your place hasn’t been used.` : `This test needs room for ${ckb(need.toString())} test CKB${study.followUpReward ? ", including a possible follow-up" : ""}. You can currently receive ${ckb(room.toString())}. Your place hasn’t been used. Adding money to your wallet won’t fix this.`}>
      {user?.setup && room === 0n && <Go href={`/payments/receive?next=${encodeURIComponent(path)}`}>Get set up</Go>}
      <button className={user?.setup && room === 0n ? "btn" : "btn primary"} disabled={busy} onClick={checkRoom}>{busy ? "Checking…" : "Check again"}</button><Link className="btn" href="/explore">Explore tests</Link>
    </Notice>
  );
  if (room !== null) return (
    <>
      <Title sub="We checked your account before you start.">Ready to receive rewards</Title>
      <div className="card stack pad">
        <Row label="Test reward">{ckb(study.reward)} test CKB</Row>
        {study.followUpReward && <Row label="Optional follow-up">{ckb(study.followUpReward)} test CKB</Row>}
        <Row label="Room to receive">{ckb(room.toString())} test CKB</Row>
        <span className="badge ok" style={{ alignSelf: "flex-start" }}>Ready to receive</span>
        <p>You don’t need to add funds to take this test. We’ll check again when the researcher pays you.</p>
        <TestnetNote />
        <button className="btn primary" disabled={busy} onClick={claim}>{busy ? "Holding your place…" : "Begin attempt"}<ArrowRight aria-hidden="true" /></button>
        <Link className="btn ghost" href="/explore">Leave study</Link>
        <ErrorText>{error}</ErrorText>
      </div>
    </>
  );
  return (
    <>
      <div className="row wrap">
        <span className="badge cool">{study.isOwner ? "Study preview" : study.product}</span><span className="badge">{deviceName[study.device]}</span><span className="badge">{study.minutes} min</span>
      </div>
      <Title sub={<span className="prewrap">{study.task}</span>}>{study.name}</Title>
      <div className="card stack pad">
        <Row label="For a documented attempt">{ckb(study.reward)} test CKB</Row>
        {study.followUpReward && <Row label="Optional follow-up, if asked">{ckb(study.followUpReward)} test CKB</Row>}
        <TestnetNote />
        {!user?.payments && <p><b>Payments are still being tested.</b> Your reward is recorded as owed once the researcher accepts your attempt, but it can’t be paid out yet.</p>}
        <Line />
        <h3>Before you start</h3>
        {study.experience && <p>This study is for people who are: {study.experience}</p>}
        <p>You can stop at any point. Tell us what you expected and what happened. The reward is the same either way.</p>
        <p>Only your responses and chosen pin are shared with the researcher. They see your display name if you’ve set one, otherwise a number. Never your email. No background recording. Never share a code or private key.</p>
        <p>{study.targetHost ? <>You’ll open <b>{study.targetHost}</b> in a new tab.</> : "You’ll work from a screenshot. Nothing else opens."}</p>
        {study.isOwner ? <p><b>This is what testers see.</b> You can’t take part in your own study.</p> : (
          <>
            <label className="check"><input type="checkbox" checked={isNew} onChange={(e) => setNew(e.target.checked)} /><span>I’m new to {study.product}.</span></label>
            <label className="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span>I agree to share my responses for this study.</span></label>
            {user
              ? <button className="btn primary" disabled={!isNew || !agree || busy} onClick={user.payments ? checkRoom : claim}>{!busy ? "Start test" : user.payments ? "Checking your account…" : "Holding your place…"}<ArrowRight aria-hidden="true" /></button>
              : <button className="btn primary" disabled={opening} onClick={signIn}>{opening ? "Opening…" : "Sign in to start"}</button>}
            <small>We’ll hold your place for 10 minutes. You never need to add money to take part.</small>
          </>
        )}
        {busy && user?.payments && <button className="btn ghost" onClick={cancelConnect}>Cancel</button>}
        <ErrorText>{error}</ErrorText>
      </div>
    </>
  );
}
