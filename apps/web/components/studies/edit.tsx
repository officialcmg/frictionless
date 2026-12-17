"use client";

import { ArrowRight, MousePointer2, Upload, Wallet, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { budget, draftProblems, SHANNONS_PER_CKB, type DraftProblems, type Study, type StudyDraft } from "@frictionless/contracts";
import { api, messageOf } from "../api.ts";
import { useSession } from "../session.tsx";
import { ckb, deviceName, ErrorText, FocusShell, Line, Loader, Notice, Row, Shell, Steps, Symbol, TestnetNote, TextField, useAction, useData } from "../ui.tsx";

const whole = (n: number) => n.toLocaleString("en-US");
const stepFields: (keyof StudyDraft)[][] = [["name", "product", "targetUrl", "task", "learningGoal", "imageId"], ["access", "slots", "device", "experience", "minutes", "reward", "followUpReward", "followUpLimit"]];

export function EditStudy({ id, step }: { id: string; step: number }) {
  const study = useData<Study>(`/studies/${id}`);
  const router = useRouter();
  const published = study.data && study.data.status !== "draft";
  useEffect(() => { if (published) router.replace(`/studies/${id}`); }, [published, router, id]);
  if (!study.data || published) return <Shell section="studies" width="mini"><Loader state={study}>{() => <p>Opening your study…</p>}</Loader></Shell>;
  return <Editor study={study.data} step={step} />;
}

/** Saves edits one at a time, in order, shortly after typing stops. */
function useDraft(study: Study) {
  const [draft, setDraft] = useState(study.draft);
  const [status, setStatus] = useState<"saved" | "saving" | "failed">("saved");
  const [problem, setProblem] = useState("");
  const latest = useRef(study.draft);
  const dirty = useRef(false);
  const revision = useRef(study.revision);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const flush = useCallback((): Promise<void> => {
    clearTimeout(timer.current);
    queue.current = queue.current.catch(() => {}).then(async () => {
      if (!dirty.current) return;
      dirty.current = false;
      setStatus("saving");
      try {
        const saved = await api<{ revision: number }>(`/studies/${study.id}/draft`, { draft: latest.current, revision: revision.current }, "PUT");
        revision.current = saved.revision;
        setStatus(dirty.current ? "saving" : "saved");
        setProblem("");
      } catch (error) {
        dirty.current = true;
        setStatus("failed");
        setProblem(messageOf(error));
        throw error;
      }
    });
    return queue.current;
  }, [study.id]);

  const change = useCallback((changes: Partial<StudyDraft>) => {
    latest.current = { ...latest.current, ...changes };
    dirty.current = true;
    setDraft(latest.current);
    setStatus("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush().catch(() => {}), 700);
  }, [flush]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty.current) event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => { window.removeEventListener("beforeunload", warn); void flush().catch(() => {}); };
  }, [flush]);

  return { draft, change, flush, status, problem, revision };
}

function Editor({ study, step }: { study: Study; step: number }) {
  const { draft, change, flush, status, problem, revision } = useDraft(study);
  const router = useRouter();
  const { busy, error, run } = useAction();
  const { user, connect, cancelConnect } = useSession();
  const checkId = useRef(0);
  useEffect(() => () => { checkId.current++; }, [step]);
  const [checking, setChecking] = useState(false);
  const [balance, setBalance] = useState<bigint | null>(null);
  // Share a recent snapshot between the budget and review steps of this draft.
  useEffect(() => {
    if (balance === null) return;
    const timer = setTimeout(() => setBalance(null), 60_000);
    return () => clearTimeout(timer);
  }, [balance]);
  const checkBalance = async (current: number) => {
    setChecking(true);
    try {
      const { canSend } = await (await connect()).balances();
      if (current !== checkId.current) return null;
      setBalance(canSend);
      return canSend;
    } finally { setChecking(false); }
  };
  const [shortfall, setShortfall] = useState<bigint | null>(null);
  const [tried, setTried] = useState(0);
  const problems = draftProblems(draft);
  const shown: DraftProblems = tried >= step ? problems : {};
  const here = (stepFields[step - 1] ?? Object.keys(draft)) as (keyof StudyDraft)[];
  const blocked = here.some((field) => problems[field]);
  const base = `/studies/${study.id}/edit?step=`;

  const next = () => run(async () => {
    const current = ++checkId.current;
    setTried(step);
    if (blocked) return;
    await flush();
    if (current !== checkId.current) return;
    if (step < 3) return router.push(base + (step + 1));
    // A snapshot, not a reservation or approval to send funds.
    if (user?.payments) {
      const available = balance ?? await checkBalance(current);
      if (available === null || current !== checkId.current) return;
      const needed = BigInt(budget(draft).total) * SHANNONS_PER_CKB;
      if (available < needed) {
        setBalance(null);
        return setShortfall(needed - available);
      }
    }
    await api(`/studies/${study.id}/publish`, { revision: revision.current });
    router.push(`/studies/${study.id}/invite`);
  });
  const leave = () => run(async () => { await flush(); router.push("/studies"); });

  if (shortfall !== null && step === 3) return (
    <Shell section="payments" width="mini">
      <Notice label="Funding required" title="You need more payment capacity." icon={Wallet}
        text={`This study needs ${whole(budget(draft).total)} test CKB including fees. You’re short by ${ckb(shortfall.toString())} CKB. Your draft is saved.`}>
        <Link className="btn primary" href="/payments/add">Add test CKB</Link>
        <Link className="btn" href="/payments">Review balance</Link>
        <Link className="btn" href={base + 2} onClick={() => setShortfall(null)}>Edit study</Link>
      </Notice>
    </Shell>
  );

  const [heading, text, action] = ([
    ["Give them one task.", "Describe their goal without giving away the steps.", "Choose participants"],
    ["Who should try it?", "Invite people who are new to this product.", "Review study"],
    ["Ready to share?", "Check the brief and your maximum spend.", "Publish study"],
  ] as const)[step - 1]!;

  return (
    <FocusShell title="Create a study" exit={
      <div className="accountBar">
        <small role="status">{{ saved: "Saved", saving: "Saving…", failed: "Not saved" }[status]}</small>
        <button className="btn ghost flushRight" disabled={busy} onClick={leave}>Save &amp; exit<X aria-hidden="true" /></button>
      </div>}>
      <main className="main slim">
        <Steps step={step} title={heading} text={text} />
        <div className="two form">
          <div className="stack">
            {step === 1 && <Brief draft={draft} change={change} problems={shown} />}
            {step === 2 && <Audience draft={draft} change={change} problems={shown} />}
            {step === 3 && <Review draft={draft} base={base} />}
            <Line />
            {step === 3 && blocked && <p className="danger">{Object.values(problems)[0]} <Link className="link" href={base + (stepFields[0]!.some((f) => problems[f]) ? 1 : 2)}>Fix this</Link></p>}
            {step < 3 && tried >= step && blocked && <span className="error" role="alert">Check the highlighted answers before you continue.</span>}
            <ErrorText>{error || problem}</ErrorText>
            <div className="between">
              {checking ? <button className="btn ghost" onClick={() => { checkId.current++; cancelConnect(); }}>Cancel</button> : <Link className="btn ghost flushLeft" href={step === 1 ? "/studies" : base + (step - 1)}>Back</Link>}
              <button className="btn primary" onClick={next} disabled={busy || (step === 3 && blocked)}>{checking ? "Checking balance…" : busy ? "Saving…" : action}<ArrowRight aria-hidden="true" /></button>
            </div>
          </div>
          {step === 1 ? <Screenshot studyId={study.id} draft={draft} change={change} error={shown.imageId} /> : <BudgetCard draft={draft} balance={balance} busy={busy}
            check={() => run(async () => { await checkBalance(++checkId.current); })} />}
        </div>
      </main>
    </FocusShell>
  );
}

type Part = { draft: StudyDraft; change: (changes: Partial<StudyDraft>) => void; problems: DraftProblems };

function Brief({ draft, change, problems }: Part) {
  return (
    <>
      <TextField label="Study name" value={draft.name} onChange={(name) => change({ name })} error={problems.name} maxLength={120} placeholder="First payment" />
      <TextField label="Product" value={draft.product} onChange={(product) => change({ product })} error={problems.product} maxLength={120} />
      <TextField label="Testnet link · Optional" type="url" value={draft.targetUrl} onChange={(targetUrl) => change({ targetUrl })} error={problems.targetUrl} maxLength={2048}
        placeholder="https://" hint="Leave this empty to have people work from the screenshot only." />
      <TextField label="Task for participants" value={draft.task} onChange={(task) => change({ task })} error={problems.task} rows={4} maxLength={2000} />
      <TextField label="What do you want to learn? · Private" value={draft.learningGoal} onChange={(learningGoal) => change({ learningGoal })} rows={3} maxLength={2000} hint="Only you can see this." />
    </>
  );
}

function Screenshot({ studyId, draft, change, error }: { studyId: string; draft: StudyDraft; change: Part["change"]; error?: string | undefined }) {
  const [clean, setClean] = useState(false);
  const { busy, error: failed, run } = useAction();
  return (
    <aside className="card stack pad">
      <div className="signal">Reference image</div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {draft.imageId && <img className="thumb" src={`/api/images/${draft.imageId}`} alt="Your reference screenshot" />}
      <p>Upload a safe example of one screen. Remove personal details and secrets first.</p>
      <label className="check"><input type="checkbox" checked={clean} onChange={(e) => setClean(e.target.checked)} /><span>I’ve removed personal details, codes and keys.</span></label>
      <label className="btn upload">
        {busy ? "Uploading…" : draft.imageId ? "Replace image" : "Upload image"}<Upload aria-hidden="true" />
        <input type="file" accept="image/png,image/jpeg,image/webp" disabled={!clean || busy} aria-label="Reference image" onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void run(async () => change({ imageId: (await api<{ imageId: string }>(`/studies/${studyId}/image`, file)).imageId }));
        }} />
      </label>
      <small>PNG, JPEG or WebP, up to 4 MB.</small>
      <ErrorText>{failed || error}</ErrorText>
    </aside>
  );
}

function NumberField({ label, unit, value, onChange, error }: { label: string; unit: string; value: number; onChange: (value: number) => void; error?: string | undefined }) {
  const [text, setText] = useState(String(value));
  return (
    <label className="nlabel">
      {label}
      <span className="field num">
        <input inputMode="numeric" value={text} aria-invalid={Boolean(error)} maxLength={6} onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "");
          setText(digits);
          onChange(Number(digits || 0));
        }} />
        <small>{unit}</small>
      </span>
      <ErrorText>{error}</ErrorText>
    </label>
  );
}

function Audience({ draft, change, problems }: Part) {
  const choices = [["public", "Public", "Listed in Explore tests."], ["unlisted", "Unlisted", "Only people with the link can find it. Anyone can forward the link."]] as const;
  return (
    <>
      <fieldset className="accessGroup">
        <legend>Who can join?</legend>
        {choices.map(([value, label, text]) => (
          <label className="access" key={value}>
            <input type="radio" name="access" checked={draft.access === value} onChange={() => change({ access: value })} />
            <span><b>{label}</b><small>{text}</small></span>
          </label>
        ))}
      </fieldset>
      <div className="pair">
        <NumberField label="Participants" unit="people" value={draft.slots} onChange={(slots) => change({ slots })} error={problems.slots} />
        <div>
          <label className="label" htmlFor="device">Device</label>
          <select id="device" className="field" value={draft.device} onChange={(e) => change({ device: e.target.value as StudyDraft["device"] })}>
            {Object.entries(deviceName).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      </div>
      <TextField label="Experience · Optional" value={draft.experience} onChange={(experience) => change({ experience })} maxLength={200} placeholder="Familiar with CKB"
        hint="Everyone must also be new to your product." />
      <NumberField label="Estimated time" unit="minutes" value={draft.minutes} onChange={(minutes) => change({ minutes })} error={problems.minutes} />
      <div className="pair">
        <NumberField label="Per attempt" unit="CKB" value={draft.reward} onChange={(reward) => change({ reward })} error={problems.reward} />
        <NumberField label="Per follow-up" unit="CKB" value={draft.followUpReward} onChange={(followUpReward) => change({ followUpReward })} error={problems.followUpReward} />
      </div>
      <NumberField label="Follow-up limit" unit="per study" value={draft.followUpLimit} onChange={(followUpLimit) => change({ followUpLimit })} error={problems.followUpLimit} />
      <small>Set the limit to 0 to skip follow-ups. Completed and stopped attempts pay equally.</small>
    </>
  );
}

function BudgetCard({ draft, balance, busy, check }: {
  draft: StudyDraft; balance: bigint | null; busy: boolean; check: () => void;
}) {
  const { user } = useSession();
  const { attempts, followUps, fees, total } = budget(draft);
  const problems = draftProblems(draft);
  const short = balance === null ? 0n : BigInt(total) * SHANNONS_PER_CKB - balance;
  const issue = problems.slots ?? problems.reward ?? problems.followUpLimit ?? problems.followUpReward;
  return (
    <aside className="card pad stack budget" aria-live="polite">
      <h3>Study budget</h3>
      <Row label={`${whole(draft.slots)} × ${whole(draft.reward)} CKB per attempt`}>{whole(attempts)} CKB</Row>
      <Row label={`${whole(draft.followUpLimit)} × ${whole(draft.followUpReward)} CKB per follow-up`}>{whole(followUps)} CKB</Row>
      <Row label="Routing fee cap">{whole(fees)} CKB</Row>
      <Line />
      <Row label="Maximum spend">{whole(total)} CKB</Row>
      {user?.payments && (balance === null
        ? <button className="btn" disabled={busy} onClick={check}>Check my payment balance</button>
        : <Row label="Available before launch">{ckb(balance.toString())} CKB</Row>)}
      {!issue && balance !== null && (short > 0n ? <><b className="problemText">Short by {ckb(short.toString())} CKB</b><Link className="link" href="/payments">View payment balances</Link></> : <span className="badge ok" style={{ alignSelf: "flex-start" }}>Budget covered</span>)}
      {issue ? <b className="problemText">{issue}</b> : <small>This is a limit, not a charge. You approve every payment, and its real fee, separately.</small>}
      <TestnetNote />
    </aside>
  );
}

function Review({ draft, base }: { draft: StudyDraft; base: string }) {
  const rows: [string, ReactNode][] = [
    ["Participants", `${whole(draft.slots)} new to ${draft.product || "your product"}`], ["Device", deviceName[draft.device]], ["Time", `${draft.minutes} minutes`],
    ["Access", draft.access === "public" ? "Public · Explore tests" : "Unlisted · Link only"], ["Opens", draft.targetUrl.trim() || "Screenshot only"],
  ];
  return (
    <>
      <div className="row"><Symbol icon={MousePointer2} /><div><h3>{draft.name || "Untitled study"}</h3><p>{draft.product}</p></div></div>
      <p className="sub prewrap">{draft.task}</p>
      {rows.map(([label, value]) => <Row key={label} label={label}><span style={{ overflowWrap: "anywhere" }}>{value}</span></Row>)}
      <Link className="link" href={`${base}2`}>Edit participants and budget</Link>
      <Link className="link" href={`${base}1`}>Edit brief</Link>
      <div className="card stack pad tight"><b>Each payout needs your approval.</b><p>Publishing doesn’t lock funds or send a payment. After publishing, these terms can’t change.</p></div>
    </>
  );
}
