"use client";

import { ArrowUpRight, FilePenLine, MousePointer2, Plus, Scan } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { StudySummary } from "@frictionless/contracts";
import { api } from "../api.ts";
import { ErrorText, Loader, Notice, Shell, Symbol, Title, useAction, useData } from "../ui.tsx";

const filters = [["all", "All studies"], ["open", "Active"], ["closed", "Completed"], ["draft", "Drafts"]] as const;

export function NewStudy({ children, className = "btn primary" }: { children: string; className?: string }) {
  const router = useRouter();
  const { busy, error, run } = useAction();
  return (
    <div>
      <button className={className} disabled={busy} onClick={() => run(async () => {
        const { id } = await api<{ id: string }>("/studies", {});
        router.push(`/studies/${id}/edit`);
      })}>{children}<Plus aria-hidden="true" /></button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

export function StudyList() {
  const studies = useData<StudySummary[]>("/studies");
  const [filter, setFilter] = useState<(typeof filters)[number][0]>("all");
  return (
    <Shell section="studies">
      <Loader state={studies}>{(all) => {
        if (!all.length) return (
          <div className="mini" style={{ margin: "0 auto", width: "100%" }}>
            <Notice label="Welcome" title="What should we try?" text="We recommend starting with one screen and one task." icon={Scan}>
              <NewStudy>Create your first study</NewStudy><Link className="btn" href="/sample">See an example</Link>
            </Notice>
          </div>
        );
        const waiting = all.filter((s) => s.awaitingReview > 0);
        const first = waiting[0];
        const total = waiting.reduce((n, s) => n + s.awaitingReview, 0);
        const shown = all.filter((s) => filter === "all" || s.status === filter);
        return (
          <>
            <div className="between wrap"><Title sub="Your tests, from first attempt to final fix.">My studies</Title><NewStudy>New study</NewStudy></div>
            {first && (
              <div className="banner">
                <div className="stack tight">
                  <div className="signal" style={{ textTransform: "none" }}>{first.product} · {first.name}</div>
                  <h2>{total === 1 ? "One attempt needs your review." : `${total} attempts need your review.`}</h2>
                </div>
                <Link className="btn" href={`/studies/${first.id}/responses`}>Review {total === 1 ? "attempt" : "attempts"}<ArrowUpRight /></Link>
              </div>
            )}
            <div className="tabs studyFilters" role="group" aria-label="Filter studies">
              {filters.map(([key, label]) => <button key={key} className={filter === key ? "active" : ""} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}
            </div>
            <div id="studyResults" aria-live="polite">
              {shown.length ? (
                <div className="card">
                  {shown.map((s) => (
                    <div className="entry" key={s.id}>
                      <Symbol icon={s.status === "draft" ? FilePenLine : MousePointer2} />
                      <div className="grow stack tight">
                        <h3><span className={`dotlive ${s.status === "draft" ? "draft" : s.status === "closed" ? "closed" : s.awaitingReview ? "review" : ""}`} aria-hidden="true" />{s.name || "Untitled study"}</h3>
                        <p>{s.status === "draft" ? "Draft · Not published yet" : `${s.status === "open" ? "Active" : "Completed"} · ${s.submitted} of ${s.slots} attempts${s.awaitingReview ? ` · ${s.awaitingReview} awaiting review` : ""}`}</p>
                        {s.status !== "draft" && s.slots > 0 && <span className={`meter ${s.awaitingReview ? "review" : ""}`} aria-hidden="true"><i style={{ width: `${Math.min(100, Math.round((s.submitted / s.slots) * 100))}%` }} /></span>}
                      </div>
                      <Link className="link" href={s.status === "draft" ? `/studies/${s.id}/edit` : `/studies/${s.id}`}>{s.status === "draft" ? "Continue" : "View study"}<ArrowUpRight /></Link>
                    </div>
                  ))}
                </div>
              ) : <p>Nothing here yet.</p>}
            </div>
          </>
        );
      }}</Loader>
    </Shell>
  );
}
