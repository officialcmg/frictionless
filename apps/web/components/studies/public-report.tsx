"use client";

import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import type { PublicReport as Data } from "@frictionless/contracts";
import { Loading, Notice, SiteHeader, useData } from "../ui.tsx";

export function PublicReport({ path }: { path: string }) {
  const { data: r, error } = useData<Data>(path);
  const [first, ...rest] = r?.findings ?? [];
  return (
    <div className="page">
      <SiteHeader />
      <main className="main slim stack gap">
        {error ? <Notice label="Not available" title="This report isn’t shared." text="The link may have been turned off. Ask the team for a new one." icon={TriangleAlert}><Link className="btn" href="/">Go home</Link></Notice> : !r ? <Loading /> : (
          <>
            <div className="row wrap"><span className="badge cool">Shared report</span><span className="signal" style={{ textTransform: "none" }}>{r.product} &nbsp; / &nbsp; {r.studyName}</span></div>
            <div className="stack tight">
              <h1>{first ? `${first.count} of ${r.submitted} ${first.title}` : r.studyName}</h1>
              <p className="sub">{r.submitted === 1 ? "One first-time user" : `${r.submitted} first-time users`} tried this. {r.stopped} got stuck.</p>
            </div>
            <div className="pair">
              <div className="card stack pad"><div className="number">{r.stopped} of {r.submitted}</div><h3>Got stuck</h3></div>
              <div className="card stack pad"><div className="number">{r.finished} of {r.submitted}</div><h3>Finished</h3></div>
            </div>
            {first?.suggestion && <div className="banner"><div className="stack"><h2>What to try next</h2><p className="prewrap">{first.suggestion}</p></div></div>}
            {rest.map((f, i) => <div className="card stack pad" key={i}><h3>{f.count} of {r.submitted} {f.title}</h3>{f.suggestion && <p className="prewrap">{f.suggestion}</p>}</div>)}
            <small>Small samples describe these sessions only.</small>
          </>
        )}
      </main>
    </div>
  );
}
