"use client";

import { ArrowRight, Clock3, ExternalLink, MousePointer2, TimerOff, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Attempt as Data, Pin } from "@frictionless/contracts";
import { api, ApiError } from "../api.ts";
import { Capture, PinPicker } from "../capture.tsx";
import { ReceiveReward, usePreparedRequest } from "../payments.tsx";
import { useSession } from "../session.tsx";
import { Back, ckb, ErrorText, FocusShell, Go, Line, Loader, Notice, rewardLabel, Row, Shell, Steps, Symbol, TestnetNote, TextField, Title, useAction, useData } from "../ui.tsx";

type Notes = { prediction: string; outcome: "finished" | "stopped" | null; explanation: string; pin: Pin | null; pinDescription: string; reply: string };
const blank: Notes = { prediction: "", outcome: null, explanation: "", pin: null, pinDescription: "", reply: "" };

/** Keeps unsent answers on this device, so a lost connection or closed tab doesn't lose them. */
function useNotes(attemptId: string) {
  const key = `frictionless-attempt-${attemptId}`;
  const [notes, setNotes] = useState(blank);
  useEffect(() => {
    try { setNotes({ ...blank, ...JSON.parse(localStorage.getItem(key) ?? "{}") }); } catch { /* Storage is off. Typing still works. */ }
  }, [key]);
  const change = (changes: Partial<Notes>) => setNotes((old) => {
    const next = { ...old, ...changes };
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Same as above. */ }
    return next;
  });
  const clear = () => { setNotes(blank); try { localStorage.removeItem(key); } catch { /* Same as above. */ } };
  return { notes, change, clear };
}

export function Attempt({ id }: { id: string }) {
  const attempt = useData<Data>(`/attempts/${id}`);
  const form = useNotes(id);
  if (!attempt.data) return <Shell section="explore" width="mini"><Loader state={attempt}>{() => null}</Loader></Shell>;
  const a = attempt.data;
  if (a.status === "submitted") return <Submitted attempt={a} form={form} reload={attempt.reload} />;
  if (a.status === "expired" && a.prediction === null) return (
    <Shell section="explore" width="mini">
      <Notice label="Place released" title="Your place was released." text="The test wasn’t started within 10 minutes, so someone else can take the place. Open the study link again to check for another." icon={TimerOff}>
        <Link className="btn primary" href="/explore">Explore tests</Link>
      </Notice>
    </Shell>
  );
  const Step = a.prediction === null ? Predict : Describe;
  return (
    <FocusShell title={`${a.product} · ${a.studyName}`} exit={<Link className="btn ghost flushRight" href="/earnings">Save &amp; exit<X aria-hidden="true" /></Link>}>
      <main className="main"><Step attempt={a} form={form} reload={attempt.reload} /></main>
    </FocusShell>
  );
}

type StepProps = { attempt: Data; form: ReturnType<typeof useNotes>; reload: () => Promise<void> };

const Task = ({ attempt }: { attempt: Data }) => (
  <>
    <div className="row"><Symbol icon={MousePointer2} /><div><h3>{attempt.studyName}</h3><p>{attempt.product}</p></div></div>
    <p className="sub prewrap">{attempt.task}</p>
  </>
);

function Predict({ attempt, form: { notes, change }, reload }: StepProps) {
  const { busy, error, run } = useAction();
  return (
    <>
      <Steps step={1} of={2} title="What do you think happens next?" text="Describe what you expect before you try it." />
      <div className="two">
        <Capture imageId={attempt.imageId} />
        <div className="stack">
          <Task attempt={attempt} />
          <TextField label="What do you expect to happen?" value={notes.prediction} onChange={(prediction) => change({ prediction })} rows={4} maxLength={4000} />
          <small>Once you continue, this first impression is saved and can’t be changed.</small>
          <button className="btn primary" disabled={busy || !notes.prediction.trim()} onClick={() => run(async () => {
            try { await api(`/attempts/${attempt.id}/prediction`, { prediction: notes.prediction }, "PUT"); }
            finally { await reload(); }
          })}>{busy ? "Saving…" : "Save and continue"}<ArrowRight aria-hidden="true" /></button>
          <ErrorText>{error}</ErrorText>
        </div>
      </div>
    </>
  );
}

function Describe({ attempt, form: { notes, change, clear }, reload }: StepProps) {
  const { busy, error, run } = useAction();
  const [opened, setOpened] = useState(Boolean(notes.outcome));
  const ready = notes.outcome && notes.explanation.trim() && notes.pinDescription.trim();
  return (
    <>
      <Steps step={2} of={2} title="How did it go?" text="Try the task, then mark the part of the screen that influenced your decision." />
      <div className="two">
        <PinPicker imageId={attempt.imageId} pin={notes.pin} onChange={(pin) => change({ pin })} />
        <div className="stack">
          <Task attempt={attempt} />
          {attempt.targetUrl
            ? <div className="stack tight"><a className={opened ? "btn" : "btn primary"} href={attempt.targetUrl} target="_blank" rel="noopener noreferrer" onClick={() => setOpened(true)}>Open {new URL(attempt.targetUrl).hostname}<ExternalLink aria-hidden="true" /></a><small>It opens in a new tab. Come back here when you finish or get stuck.</small></div>
            : <p>Use the screenshot. Decide what you would do next, then tell us below.</p>}
          <fieldset className="accessGroup">
            <legend>Your experience</legend>
            <div className="choice">
              {([["finished", "I finished"], ["stopped", "I got stuck"]] as const).map(([value, label]) => (
                <label className="option" key={value}><input type="radio" name="outcome" checked={notes.outcome === value} onChange={() => change({ outcome: value })} />{label}</label>
              ))}
            </div>
          </fieldset>
          <div className="card stack pad tight"><small>Your prediction</small><b className="prewrap">{attempt.prediction}</b></div>
          <TextField label="What happened?" value={notes.explanation} onChange={(explanation) => change({ explanation })} rows={4} maxLength={4000} />
          <TextField label="What influenced your decision?" value={notes.pinDescription} onChange={(pinDescription) => change({ pinDescription })} maxLength={1000} hint="Describe it in words too, so it’s clear without the pin." />
          <p className="small">Both outcomes earn the same reward. Never include a code or private key.</p>
          <button className={opened || ready || !attempt.targetUrl ? "btn primary" : "btn"} disabled={busy || !ready} onClick={() => run(async () => {
            try {
              await api(`/attempts/${attempt.id}/submit`, { outcome: notes.outcome, explanation: notes.explanation, pin: notes.pin, pinDescription: notes.pinDescription });
            } catch (problem) {
              // A repeat after a lost reply means the first one arrived.
              if (!(problem instanceof ApiError && problem.code === "already_saved")) throw problem;
            }
            clear();
            await reload();
          })}>{busy ? "Sending…" : "Send feedback"}<ArrowRight aria-hidden="true" /></button>
          <ErrorText>{error}</ErrorText>
        </div>
      </div>
    </>
  );
}

function Submitted({ attempt, form: { notes, change, clear }, reload }: StepProps) {
  const { busy, error, run } = useAction();
  const { user } = useSession();
  const question = attempt.clarification;
  usePreparedRequest(attempt, reload);
  if (attempt.rewardId && user?.payments) return (
    <Shell section="payments" width="mini moneyPage">
      <Back href="/earnings">Earnings</Back>
      <Title sub={`${attempt.product} · Test reward`}>{attempt.studyName}</Title>
      <div className="card stack pad">
        <ReceiveReward rewardId={attempt.rewardId} changed={reload} />
        {attempt.followUp?.state === "asked" && <><Line /><p>The researcher has one optional follow-up worth {ckb(attempt.followUp.reward)} test CKB.</p><Go href={`/attempts/${attempt.id}/follow-up`}>View follow-up</Go></>}
      </div>
      <TestnetNote />
    </Shell>
  );
  if (!question) return (
    <Shell section="explore" width="mini">
      <Notice label={attempt.rewardState === "in_review" ? "Awaiting review" : !user?.payments && attempt.rewardState === "owed" ? "Waiting for payment" : rewardLabel[attempt.rewardState!]} title={attempt.rewardState === "received" ? "Reward received." : attempt.rewardId ? "Your attempt was accepted." : "Feedback sent."} icon={Clock3}
        text={attempt.rewardState === "in_review" ? attempt.prepared.attempt ? "You’re all done. When the researcher accepts and pays, your reward arrives by itself." : "The researcher will review your feedback. You can track your reward in Earnings." : `${ckb(attempt.reward)} test CKB. You can track it in Earnings.`}>
        <Go href="/earnings">View earnings</Go>
      </Notice>
    </Shell>
  );
  return (
    <Shell section="payments">
      <div className="prompt"><h1>The researcher has a question.</h1><p>Your original answers stay as you sent them. Your reward is still reserved.</p></div>
      <div className="two">
        <PinPicker imageId={attempt.imageId} pin={notes.pin} onChange={(pin) => change({ pin })} />
        <div className="card stack pad">
          <Row label={attempt.studyName}>{ckb(attempt.reward)} test CKB</Row>
          <small>They asked</small><h3 className="prewrap">{question.note}</h3>
          <TextField label="Your reply" value={notes.reply} onChange={(reply) => change({ reply })} rows={4} maxLength={4000} />
          {question.reason === "pin" && <small>Mark the spot on the screen too, if you can.</small>}
          <button className="btn primary" disabled={busy || !notes.reply.trim()} onClick={() => run(async () => {
            await api(`/attempts/${attempt.id}/clarification`, { reply: notes.reply, pin: notes.pin });
            clear();
            await reload();
          })}>{busy ? "Sending…" : "Send reply"}<ArrowRight aria-hidden="true" /></button>
          <ErrorText>{error}</ErrorText>
          <TestnetNote />
        </div>
      </div>
    </Shell>
  );
}

function Thanks({ attempt, reload }: { attempt: Data; reload: () => Promise<void> }) {
  usePreparedRequest(attempt, reload);
  return (
    <Shell section="payments" width="mini">
      <Notice label="Reply sent" title="Thanks for explaining." icon={Clock3} text={`Your first reward is yours to keep. Your extra ${ckb(attempt.followUp!.reward)} test CKB is in review.`}><Go href="/earnings">View earnings</Go></Notice>
    </Shell>
  );
}

export function FollowUp({ id }: { id: string }) {
  const attempt = useData<Data>(`/attempts/${id}`);
  const { busy, error, run } = useAction();
  const { user } = useSession();
  const [reply, setReply] = useState("");
  const send = (body: object) => run(async () => { await api(`/attempts/${id}/follow-up`, body); await attempt.reload(); });
  const a = attempt.data, f = a?.followUp;
  if (a && f?.state === "replied" && !f.rewardId) return <Thanks attempt={a} reload={attempt.reload} />;
  if (!a || !f) return (
    <Shell section="payments" width="mini"><Loader state={attempt}>{() => <Notice label="Follow-up" title="There’s no question here." text="The researcher hasn’t asked a follow-up for this attempt." icon={Clock3}><Go href="/earnings">View earnings</Go></Notice>}</Loader></Shell>
  );
  if (f.rewardId && user?.payments) return (
    <Shell section="payments" width="mini moneyPage">
      <Back href="/earnings">Earnings</Back>
      <Title sub={`${a.studyName} · Follow-up`}>{f.rewardState === "received" ? "Reward received" : "Follow-up reward"}</Title>
      <div className="card stack pad"><ReceiveReward rewardId={f.rewardId} changed={attempt.reload} /></div>
      <TestnetNote />
    </Shell>
  );
  if (f.state !== "asked") return (
    <Shell section="payments" width="mini">
      <Notice label={f.state === "declined" ? "Follow-up" : "Reply sent"} title={f.state === "declined" ? "No problem." : "Thanks for explaining."} icon={Clock3}
        text={f.state === "declined" ? "You skipped this question. Your first reward isn’t affected." : `Your first reward is yours to keep. Your extra ${ckb(f.reward)} test CKB is accepted.`}>
        <Go href="/earnings">View earnings</Go>
      </Notice>
    </Shell>
  );
  return (
    <FocusShell title={`${a.product} · ${a.studyName}`} exit={<Link className="btn ghost" href="/earnings">Not now<X aria-hidden="true" /></Link>}>
      <main className="main">
        <Steps step={3} title="One more question?" text="This is optional. Your first payment is yours to keep." />
        <div className="two">
          <Capture imageId={a.imageId} />
          <div className="stack">
            <span className="badge cool" style={{ alignSelf: "flex-start" }}>Extra reward · {ckb(f.reward)} test CKB</span>
            <h2 className="prewrap">{f.question}</h2>
            <TextField label="Your reply" value={reply} onChange={setReply} rows={5} maxLength={4000} />
            <button className="btn primary" disabled={busy || !reply.trim()} onClick={() => send({ reply })}>{busy ? "Sending…" : "Send reply"}<ArrowRight aria-hidden="true" /></button>
            <button className="btn ghost" disabled={busy} onClick={() => send({ decline: true })}>No thanks</button>
            <ErrorText>{error}</ErrorText>
          </div>
        </div>
      </main>
    </FocusShell>
  );
}
