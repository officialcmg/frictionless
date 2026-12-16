"use client";

import Link from "next/link";
import { useState } from "react";
import type { Report, StudySummary } from "@frictionless/contracts";
import { Back, Loader, Shell, Title, useData } from "../ui.tsx";

function Result({ revised, name, title, count, total }: {
  revised?: boolean; name: string; title: string; count: number; total: number;
}) {
  const filled = "#2244fa", empty = "#e9eae8";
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
  const [studyId, setStudyId] = useState("");
  const [choice, setChoice] = useState("");
  const [show, setShow] = useState(false);
  const candidates = studies.filter(s => s.id !== original.id && s.status !== "draft" && s.submitted > 0
    && s.product.trim().toLowerCase() === original.product.trim().toLowerCase());
  const revised = candidates.find(s => s.id === studyId);
  const next = useData<Report>(revised ? `/studies/${revised.id}/report` : null);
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
          <Result revised name={revised.name} title={title} total={next.data.submitted} count={count} />
        </div>
        <p>{summary} These results describe the attempts in these studies only.</p>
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
        {!candidates.length ? <>
          <p>Run the same task on the revised version of {original.product} with new testers. You can compare the studies once the new responses arrive.</p>
          <Link className="btn primary" href="/studies">Go to my studies</Link>
        </> : <>
          <label className="label" htmlFor="retest-study">Revised study</label>
          <select id="retest-study" className="field" value={studyId} onChange={e => { setStudyId(e.target.value); setChoice(""); }}>
            <option value="">Choose a study</option>
            {candidates.map(s => <option value={s.id} key={s.id}>{s.name} · {s.submitted} attempts · {new Date(s.updatedAt).toLocaleDateString()}</option>)}
          </select>
          {revised && <Loader state={next}>{r => <>
            <label className="label" htmlFor="retest-finding">Which finding describes the same concern?</label>
            <select className="field" id="retest-finding" value={choice} onChange={e => setChoice(e.target.value)}>
              <option value="">Choose a finding</option>
              {r.findings.map(f => <option key={f.id} value={f.id}>{f.title} · {f.attempts.length} of {r.submitted}</option>)}
              <option value="none">I checked every response and nobody raised it</option>
            </select>
            <Link className="link" target="_blank" rel="noopener" href={`/studies/${revised.id}/responses`}>Review revised responses in a new tab</Link>
            <button className="btn primary" disabled={count === undefined || !r.submitted} onClick={() => setShow(true)}>Compare results</button>
          </>}</Loader>}
        </>}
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
