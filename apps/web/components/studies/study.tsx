"use client";

import { ArrowUpRight, Check, Clock3, Share2, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { SHANNONS_PER_CKB, type Finding, type Report, type Response, type ResponseDetail, type ResponseRow, type Study } from "@frictionless/contracts";
import { api } from "../api.ts";
import { Capture } from "../capture.tsx";
import { Modal, PayReward } from "../payments.tsx";
import { CopyLink } from "./invite.tsx";
import { useSession } from "../session.tsx";
import { Avatar, Back, ckb, deviceName, ErrorText, Go, Line, Loader, Notice, personName, Row, Shell, TestnetNote, TextField, Title, useAction, useData } from "../ui.tsx";

const tabs = [["report", "", "Findings"], ["responses", "/responses", "Responses"], ["payouts", "/payouts", "Payouts"]] as const;
const outcome = { finished: "Finished", stopped: "Got stuck" } as const;

function Frame({ id, tab, children }: { id: string; tab: (typeof tabs)[number][0]; children: (study: Study) => ReactNode }) {
  const study = useData<Study>(`/studies/${id}`);
  const { busy, error, run } = useAction();
  const [closing, setClosing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const confirmClose = (s: Study) => (
            <div className="card stack pad">
              <b>Close this study?</b>
              <p>Nobody new can join, and you can’t reopen it. {s.inProgress > 0 && `${s.inProgress} ${s.inProgress === 1 ? "person is" : "people are"} taking part now and can still finish. `}You still owe rewards for every useful attempt.</p>
              <div className="actions">
                <button className="btn ink" disabled={busy} onClick={() => run(async () => { await api(`/studies/${id}/close`, {}); setClosing(false); await study.reload(); })}>Close study</button>
                <button className="btn ghost" onClick={() => setClosing(false)}>Cancel</button>
              </div>
              <ErrorText>{error}</ErrorText>
            </div>
  );
  const waiting = study.data?.submitted === 0 && study.data.status !== "draft";
  return (
    <Shell section="studies" width={waiting ? "mini" : ""}>
      <Back href="/studies">My studies</Back>
      <Loader state={study}>{(s) => s.status === "draft" ? <Go href={`/studies/${id}/edit`}>Finish this draft</Go> : s.submitted === 0 ? (
        <>
            <Notice label={`0 of ${s.draft.slots} attempts`} title="Waiting for testers" icon={Users}
              text={s.status === "open" ? "Your study is open. Review each response here as it arrives." : "This study closed before anyone took part."}>
              {s.status === "open" && s.invitePath && <><Link className="btn primary" href={`/studies/${id}/invite`}>Invite testers</Link><Link className="btn" href={s.invitePath}>Preview test</Link></>}
            </Notice>
                    {s.status === "open" && (closing ? confirmClose(s) : <div className="underCard"><button className="btn ghost" onClick={() => setClosing(true)}>Close study</button></div>)}
        </>
      ) : (
        <>
          <div className="between wrap">
            <Title sub={`${s.draft.product} · ${s.submitted} of ${s.draft.slots} attempts · ${deviceName[s.draft.device]}${s.status === "closed" ? " · Closed" : ""}`}>{s.draft.name}</Title>
            <div className="actions">
              {s.status === "open" && <><button className="btn ghost" onClick={() => setClosing(true)}>Close study</button><Link className="btn" href={`/studies/${id}/invite`}>Invite testers</Link></>}
              <button className="btn" onClick={() => setSharing(true)}>Share report<Share2 aria-hidden="true" /></button>
            </div>
          </div>
          {closing && s.status === "open" && confirmClose(s)}
          <nav className="tabs" aria-label="Study">
            {tabs.map(([key, path, label]) => <Link key={key} href={`/studies/${id}${path}`} className={key === tab ? "active" : ""} aria-current={key === tab ? "page" : undefined}>{label}</Link>)}
          </nav>
          {sharing && <ShareReport study={s} reload={study.reload} close={() => setSharing(false)} />}
          {children(s)}
        </>
      )}</Loader>
    </Shell>
  );
}

function ShareReport({ study, reload, close }: { study: Study; reload: () => Promise<void>; close: () => void }) {
  const { busy, error, run } = useAction();
  const path = `/studies/${study.id}/share`;
  return (
    <Modal label="Share findings" close={close}>
      <div className="between"><h2>Share findings</h2><button className="link" onClick={close}>Close</button></div>
      <p>Anyone with the link can see counts, your findings and your suggested fixes. Names, quotes, screenshots and payment details stay private.</p>
      {study.reportPath ? (
        <>
          <CopyLink label="Report link" path={study.reportPath} />
          <Link className="btn" href={study.reportPath} target="_blank">Preview public report<ArrowUpRight aria-hidden="true" /></Link>
          <button className="btn ghost" disabled={busy} onClick={() => run(async () => { await api(path, {}, "DELETE"); await reload(); })}>Turn off link</button>
        </>
      ) : <button className="btn primary" disabled={busy} onClick={() => run(async () => { await api(path, {}); await reload(); })}>Create a link</button>}
      <ErrorText>{error}</ErrorText>
    </Modal>
  );
}

function FollowUpPanel({ response: r, path, reload }: { response: ResponseDetail; path: string; reload: () => Promise<void> }) {
  const { busy, error, run } = useAction();
  const f = r.followUp;
  if (!f) return r.rewardState === "received" && r.followUpsLeft > 0 ? <Link className="btn" href={`${path}/ask`}>Ask a paid follow-up<ArrowUpRight aria-hidden="true" /></Link> : null;
  return (
    <>
      <Line />
      <small>Your follow-up · {ckb(f.reward)} test CKB</small><h3 className="prewrap">{f.question}</h3>
      {f.state === "asked" && <span className="badge"><Clock3 aria-hidden="true" />Waiting for their reply</span>}
      {f.state === "declined" && <p>They chose not to answer. Nothing is owed for this question.</p>}
      {f.reply && <><small>Their reply</small><div className="quote prewrap">“{f.reply}”</div></>}
      {f.rewardId ? <PayReward rewardId={f.rewardId} changed={reload} /> : f.reply && (
        <button className="btn primary" disabled={busy} onClick={() => run(async () => { await api(`${path}/follow-up/accept`, {}); await reload(); })}>Accept reply · {ckb(f.reward)} test CKB</button>
      )}
      <ErrorText>{error}</ErrorText>
    </>
  );
}

export function AskFollowUp({ id, attemptId }: { id: string; attemptId: string }) {
  const path = `/studies/${id}/responses/${attemptId}`;
  const response = useData<ResponseDetail>(path);
  const router = useRouter();
  const [question, setQuestion] = useState("");
  const { busy, error, run } = useAction();
  return (
    <Shell section="studies" width="mini">
      <Loader state={response}>{(r) => (
        <>
          <Title sub="This is a separate, optional paid question.">Ask {personName(r)} one more thing.</Title>
          <div className="card stack pad">
            <div className="row"><Avatar person={r} /><b>{personName(r)}</b></div>
            <TextField label="Question" value={question} onChange={setQuestion} rows={3} maxLength={1000} />
            <Row label="Extra reward">{ckb(r.followUpReward)} test CKB</Row>
            <TestnetNote />
            <button className="btn primary" disabled={busy} onClick={() => run(async () => { await api(`${path}/follow-up`, { question }); router.push(path); })}>Send question</button>
            <Link className="btn ghost" href={path}>Cancel</Link>
            <ErrorText>{error}</ErrorText>
          </div>
        </>
      )}</Loader>
    </Shell>
  );
}

export const Findings = ({ id }: { id: string }) => <Frame id={id} tab="report">{() => <ReportBody id={id} />}</Frame>;

function ReportBody({ id }: { id: string }) {
  const report = useData<Report>(`/studies/${id}/report`);
  const responses = useData<Response[]>(`/studies/${id}/responses`);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  return (
    <Loader state={report}>{(r) => (
      <div className="two sticky">
        <Capture imageId={r.imageId} pins={[...new Map(r.findings.flatMap((f) => f.attempts).map((a) => [a.id, a])).values()]
          .flatMap((a) => (a.pin ? [{ pin: a.pin, label: a.number, name: personName(a), href: `/studies/${id}/responses/${a.id}` }] : []))} />
        <div className="stack">
          <div className="card stack pad">
            <Row label="Attempts received">{r.submitted}</Row>
            <Row label="Finished">{r.finished} of {r.submitted}</Row>
            <Row label="Got stuck">{r.stopped} of {r.submitted}</Row>
            <small>Small samples describe these sessions only.</small>
          </div>
          {r.findings.map((f, i) => editing === f.id && responses.data
            ? <FindingForm key={f.id} id={id} finding={f} responses={responses.data} done={async () => { setEditing(null); await report.reload(); }} />
            : <FindingCard key={f.id} id={id} finding={f} index={i + 1} total={r.submitted} edit={() => setEditing(f.id)} />)}
          {editing === "new" && responses.data
            ? <FindingForm id={id} responses={responses.data} done={async () => { setEditing(null); await report.reload(); }} />
            : <div className="stack tight">
                {!r.findings.length && <p>Read the responses, then name each issue you see and link the attempts that show it.</p>}
                <button className="btn primary" disabled={!responses.data} onClick={() => setEditing("new")}>Add a finding</button>
              </div>}
        </div>
      </div>
    )}</Loader>
  );
}

function FindingCard({ id, finding: f, index, total, edit }: { id: string; finding: Finding; index: number; total: number; edit: () => void }) {
  const first = f.attempts[0];
  return (
    <section className="card stack pad">
      <div className="signal">{String(index).padStart(2, "0")} &nbsp; / &nbsp; Finding</div>
      <h2>{f.attempts.length} of {total} {f.title}</h2>
      {first && <><Line /><div className="quote prewrap">“{first.prediction}”</div><small>First impression · {personName(first)}</small></>}
      {f.suggestion && <><Line /><h3>What to try next</h3><p className="prewrap">{f.suggestion}</p></>}
      <Line />
      <div className="actions">
        {f.attempts.map((a) => <Link key={a.id} className="link" href={`/studies/${id}/responses/${a.id}`}>{personName(a)}<ArrowUpRight aria-hidden="true" /></Link>)}
      </div>
      <button className="btn" onClick={edit}>Edit finding</button>
      <Link className="btn" href={`/studies/${id}/retest?finding=${f.id}`}>Compare retest</Link>
    </section>
  );
}

function FindingForm({ id, finding, responses, done }: { id: string; finding?: Finding; responses: Response[]; done: () => Promise<void> }) {
  const [title, setTitle] = useState(finding?.title ?? "");
  const [suggestion, setSuggestion] = useState(finding?.suggestion ?? "");
  const [chosen, setChosen] = useState(new Set(finding?.attempts.map((a) => a.id)));
  const { busy, error, run } = useAction();
  const path = `/studies/${id}/findings${finding ? `/${finding.id}` : ""}`;
  return (
    <section className="card stack pad">
      <h3>{finding ? "Edit finding" : "New finding"}</h3>
      <TextField label="What did they do?" value={title} onChange={setTitle} maxLength={200} placeholder="mistook funding for a fee." hint={`Reads as “${chosen.size} of ${responses.length} ${title || "mistook funding for a fee."}”`} />
      <fieldset className="accessGroup">
        <legend>Which attempts show this?</legend>
        {responses.map((r) => (
          <label className="check" key={r.id}>
            <input type="checkbox" checked={chosen.has(r.id)} onChange={(e) => setChosen((old) => { const set = new Set(old); if (e.target.checked) set.add(r.id); else set.delete(r.id); return set; })} />
            <span><b>{personName(r)}</b> · {outcome[r.outcome]}<br /><small>{r.pinDescription}</small></span>
          </label>
        ))}
      </fieldset>
      <TextField label="What to try next · Optional" value={suggestion} onChange={setSuggestion} rows={3} maxLength={1000} />
      <ErrorText>{error}</ErrorText>
      <div className="actions">
        <button className="btn primary" disabled={busy} onClick={() => run(async () => { await api(path, { title, suggestion, attemptIds: [...chosen] }, finding ? "PUT" : "POST"); await done(); })}>Save finding</button>
        <button className="btn ghost" onClick={() => void done()}>Cancel</button>
        {finding && <button className="btn ghost danger" disabled={busy} onClick={() => run(async () => { await api(path, {}, "DELETE"); await done(); })}>Delete</button>}
      </div>
    </section>
  );
}

export const Responses = ({ id }: { id: string }) => <Frame id={id} tab="responses">{() => <Roster id={id} />}</Frame>;

function Roster({ id }: { id: string }) {
  const responses = useData<Response[]>(`/studies/${id}/responses`);
  return (
    <Loader state={responses}>{(all) => (
      <div className="card">
        {all.map((r) => (
          <div className="entry" key={r.id}>
            <Avatar person={r} />
            <div className="grow stack tight"><h3>{personName(r)}</h3><p>{outcome[r.outcome]} · {r.pinDescription}</p></div>
            {r.rewardState === "in_review" && <span className="badge warn">Needs review</span>}
            {r.rewardState === "needs_reply" && <span className="badge">Waiting for reply</span>}
            <Link className="link" href={`/studies/${id}/responses/${r.id}`}>View attempt<ArrowUpRight aria-hidden="true" /></Link>
          </div>
        ))}
      </div>
    )}</Loader>
  );
}

export const Payouts = ({ id }: { id: string }) => <Frame id={id} tab="payouts">{(study) => <PayoutBody id={id} reward={study.draft.reward} />}</Frame>;

function PayoutBody({ id, reward }: { id: string; reward: number }) {
  const { user } = useSession();
  const responses = useData<ResponseRow[]>(`/studies/${id}/responses`);
  const label = { in_review: "Awaiting your review", needs_reply: "Waiting for a reply", owed: "Accepted · Not paid yet", ready: "Ready to pay", sending: "Checking payment", received: "Paid" } as const;
  return (
    <Loader state={responses}>{(all) => {
      const each = BigInt(reward) * SHANNONS_PER_CKB;
      const rows = all.flatMap((r) => [{ person: r, amount: each, state: r.rewardState, extra: false }, ...(r.extra ? [{ person: r, amount: BigInt(r.extra.amount), state: r.extra.state, extra: true }] : [])]);
      const sum = (...states: Response["rewardState"][]) => `${ckb(rows.filter((r) => states.includes(r.state)).reduce((total, r) => total + r.amount, 0n).toString())} test CKB`;
      return (
        <>
          <div className="card stack pad narrow">
            <Row label="Paid">{sum("received")}</Row>
            <Row label="Accepted, not paid yet">{sum("owed", "ready", "sending")}</Row>
            <Row label="Awaiting review">{sum("in_review", "needs_reply")}</Row>
            {!user?.payments && <p>Paying from Frictionless isn’t switched on yet. Accepted rewards stay on this list until they’re paid.</p>}
          </div>
          <div className="card narrow">
            {rows.map(({ person: r, amount, state, extra }) => (
              <div className="entry" key={r.id + extra}>
                <Avatar person={r} />
                <div className="grow stack tight"><h3>{personName(r)}</h3><p>{extra ? "Follow-up · " : ""}{ckb(amount.toString())} test CKB · {label[state]}</p></div>
                <Link className="link" href={`/studies/${id}/responses/${r.id}`}>{user?.payments && state === "ready" ? "Pay" : "View attempt"}<ArrowUpRight aria-hidden="true" /></Link>
              </div>
            ))}
          </div>
        </>
      );
    }}</Loader>
  );
}

const reasons = [["pin", "Missing or unreadable pin"], ["explanation", "Unclear explanation"], ["other", "Something else"]] as const;

export function ReviewAttempt({ id, attemptId }: { id: string; attemptId: string }) {
  const { user } = useSession();
  const response = useData<ResponseDetail>(`/studies/${id}/responses/${attemptId}`);
  const { busy, error, run } = useAction();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState<(typeof reasons)[number][0]>("pin");
  const [note, setNote] = useState("");
  const path = `/studies/${id}/responses/${attemptId}`;
  return (
    <Shell section="studies">
      <Back href={`/studies/${id}/responses`}>All responses</Back>
      <Loader state={response}>{(r) => {
        const latestPin = r.clarifications.findLast((c) => c.pin)?.pin ?? r.pin;
        return (
          <div className="two">
            <Capture imageId={r.imageId} pins={latestPin ? [{ pin: latestPin, label: r.number }] : []} />
            <div className="card stack pad">
              <div className="between"><div className="row"><Avatar person={r} /><b>{personName(r)}</b></div><span className={`badge ${r.outcome === "finished" ? "ok" : "warn"}`}>{outcome[r.outcome]}</span></div>
              <small>Before clicking</small>
              <div className="quote prewrap">“{r.prediction}”</div>
              <Line />
              <small>What happened</small>
              <h3 className="prewrap">{r.explanation}</h3>
              <p className="prewrap">{r.pin ? "Pin" : "No pin"} · {r.pinDescription}</p>
              {r.clarifications.map((c) => (
                <div className="stack tight" key={c.id}>
                  <Line /><small>You asked</small><p className="prewrap">{c.note}</p>
                  {c.reply ? <><small>They replied</small><b className="prewrap">{c.reply}</b></> : <span className="badge"><Clock3 aria-hidden="true" />Waiting for their reply</span>}
                </div>
              ))}
              <Line />
              {r.rewardId ? (
                user?.payments ? <PayReward rewardId={r.rewardId} changed={response.reload} /> : (
                  <>
                    <span className="badge ok"><Check aria-hidden="true" />Accepted</span>
                    <p>You owe {ckb(r.reward)} test CKB. Paying from Frictionless isn’t switched on yet, so this stays on your payouts list.</p>
                    <Link className="btn" href={`/studies/${id}/payouts`}>View payouts</Link>
                  </>
                )
              ) : asking ? (
                <>
                  <h3>What’s missing?</h3>
                  <p>Only ask for missing evidence. A failed attempt qualifies. The reward stays reserved for them.</p>
                  <div><label className="label" htmlFor="reason">Reason</label>
                    <select id="reason" className="field" value={reason} onChange={(e) => setReason(e.target.value as typeof reason)}>{reasons.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
                  <TextField label="Note to the tester" value={note} onChange={setNote} rows={3} maxLength={1000} placeholder="Could you mark the exact amount that made you pause?" />
                  <div className="actions">
                    <button className="btn primary" disabled={busy} onClick={() => run(async () => { await api(`${path}/clarify`, { reason, note }); setAsking(false); setNote(""); await response.reload(); })}>Request clarification</button>
                    <button className="btn ghost" onClick={() => setAsking(false)}>Cancel</button>
                  </div>
                </>
              ) : (
                <>
                  <button className="btn primary" disabled={busy} onClick={() => run(async () => { await api(`${path}/accept`, {}); await response.reload(); })}>Accept · {ckb(r.reward)} test CKB</button>
                  <p className="small">Accept any useful attempt, whether they finished or stopped. This records what you owe. It doesn’t send a payment.</p>
                  {r.rewardState === "in_review" && <button className="btn ghost" onClick={() => setAsking(true)}>Request clarification</button>}
                </>
              )}
              <FollowUpPanel response={r} path={path} reload={response.reload} />
              <ErrorText>{error}</ErrorText>
              <TestnetNote />
            </div>
          </div>
        );
      }}</Loader>
    </Shell>
  );
}
