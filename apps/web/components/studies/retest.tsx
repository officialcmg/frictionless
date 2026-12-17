"use client";

import { useRouter } from "next/navigation";
import { api } from "../api.ts";
import Link from "next/link";
import { useState } from "react";
import type { Report, StudySummary } from "@frictionless/contracts";
import { Back, ErrorText, useAction, Loader, Shell, Title, useData } from "../ui.tsx";

function Result({ revised, name, title, count, total }: {
  revised?: boolean; name: string; title: string; count: number; total: number;
}) {
  const filled = "#5b45e6", empty = "#e7e3d8";
  const percent = 100 * count / total;
  return (
    <section className="card stack pad">
      <span className={revised ? "badge ok" : "badge"}>{revised ? "Revised" : "Original"}</span>
      <div className="number">{count} of {total}</div>
      <h3>{title}</h3>
      <div className="row" aria-hidden="true">
        {total <= 10 ? Array.from({ length: total }, (_, i) => (
          <div key={i} style={{ borderRadius: 6, height: 54, flex: 1, background: i < count ? filled : empty }} />
        )) : <div style={{ borderRadius: 6, height: 54, flex: 1,
          background: `linear-gradient(to right, ${filled} ${percent}%, ${empty} ${percent}%)` }} />}
      </div>
      <p>{name}</p>
    </section>
  );
}

function Comparison({ original, studies, report, findingId }: {
  original: StudySummary; studies: StudySummary[]; report: Report; findingId?: string;
}) {
  const router = useRouter();
  const { busy, error, run } = useAction();
  const path = `/studies/${original.id}/retest`;
  const link = useData<{ id: string | null; reason: string | null }>(path);
  const [choice, setChoice] = useState("");
  const [show, setShow] = useState(false);
  const revised = studies.find(s => s.id === link.data?.id);
  const next = useData<Report>(revised?.submitted ? `/studies/${revised.id}/report` : null);
  const finding = report.findings.find(f => f.id === findingId);
  if (!finding || !report.submitted) return <p>Choose a saved finding from the original report to compare.</p>;
  const title = finding.title.charAt(0).toUpperCase() + finding.title.slice(1);
  const match = next.data?.findings.find(f => f.id === choice);
  const count = choice === "none" ? 0 : match?.attempts.length;
  if (show && revised && next.data?.submitted && count !== undefined) {
    const before = finding.attempts.length;
    const difference = Math.abs(before - count);
    const summary = report.submitted !== next.data.submitted
      ? "The groups are different sizes. Compare the share of attempts in each group."
      : difference === 0 ? "The same number of participants raised this concern in both studies."
      : `${difference} ${count < before ? "fewer" : "more"} ${difference === 1 ? "participant" : "participants"} raised the same concern.`;
    return (
      <>
        <Title sub={`${original.product} · ${report.submitted} original attempts and ${next.data.submitted} revised attempts`}>Did the fix help?</Title>
        <div className="pair">
          <Result name={original.name} title={title} total={report.submitted} count={before} />
          <Result revised name={revised.name} title={match?.title || title} total={next.data.submitted} count={count} />
        </div>
        <p>{summary} These counts describe these two groups. They can’t tell us what caused the difference.</p>
        <button className="link" onClick={() => setShow(false)}>Change comparison</button>
      </>
    );
  }
  return (
    <>
      <Title sub={original.name}>Compare retest</Title>
      <div className="card stack pad">
        <span className="badge">Original</span>
        <h3>{title}</h3>
        <p>{finding.attempts.length} of {report.submitted} participants raised this concern.</p>
        <Loader state={link}>{relation => {
          if (!relation.id) return relation.reason ? <p>{relation.reason}</p> : <>
            <p>Start with the same task and upload your revised screen. People who joined an earlier round can’t take part again.</p>
            <button className="btn primary" disabled={busy} onClick={() => run(async () => {
              const draft = await api<{ id: string }>(path, {});
              router.push(`/studies/${draft.id}/edit`);
            })}>{busy ? "Creating draft…" : "Create retest"}</button>
            <ErrorText>{error}</ErrorText>
          </>;
          if (!revised) return <Link className="btn" href="/studies">View my studies</Link>;
          if (revised.status === "draft") return <Link className="btn primary" href={`/studies/${revised.id}/edit`}>Continue retest draft</Link>;
          if (!revised.submitted) return <>
            <p>{revised.status === "closed" ? "The retest closed without responses." : "You can compare results when the first response arrives."}</p>
            <Link className="btn" href={`/studies/${revised.id}`}>View retest</Link>
          </>;
          return <>
            <span className="badge ok">Revised</span>
            <h3>{revised.name}</h3>
            <Loader state={next}>{r => <>
            <label className="label" htmlFor="retest-finding">Which finding describes the same concern?</label>
            <select className="field" id="retest-finding" value={choice} onChange={e => setChoice(e.target.value)}>
              <option value="">Choose a finding</option>
              {r.findings.map(f => <option key={f.id} value={f.id}>{f.title} · {f.attempts.length} of {r.submitted}</option>)}
              <option value="none">I checked every response and nobody raised it</option>
            </select>
            <Link className="link" target="_blank" rel="noopener" href={`/studies/${revised.id}/responses`}>Review revised responses in a new tab</Link>
            <button className="btn primary" disabled={count === undefined || !r.submitted} onClick={() => setShow(true)}>Compare results</button>
            </>}</Loader>
          </>;
        }}</Loader>
      </div>
    </>
  );
}

export function Retest({ id, findingId }: { id: string; findingId?: string }) {
  const studies = useData<StudySummary[]>("/studies");
  const report = useData<Report>(`/studies/${encodeURIComponent(id)}/report`);
  return (
    <Shell section="studies" width="slim">
      <Back href="/studies">My studies</Back>
      <Loader state={studies}>{all => <Loader state={report}>{data => {
        const original = all.find(s => s.id === id);
        return original ? <Comparison original={original} studies={all} report={data} findingId={findingId} /> : <p>Study unavailable.</p>;
      }}</Loader>}</Loader>
      <Link className="link" href={`/studies/${encodeURIComponent(id)}`}>Back to report</Link>
    </Shell>
  );
}
