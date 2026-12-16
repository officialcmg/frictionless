"use client";

import { MousePointer2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Study } from "@frictionless/contracts";
import { api } from "../api.ts";
import { Back, ErrorText, Go, Loader, Shell, Symbol, TestnetNote, Title, useAction, useData } from "../ui.tsx";

/** `plain` copies the text as it is, instead of turning a path into a full link. */
export function CopyLink({ label, path, plain = false }: { label: string; path: string; plain?: boolean }) {
  const [origin, setOrigin] = useState("");
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => setOrigin(plain ? "" : window.location.origin), [plain]);
  useEffect(() => {
    if (state !== "copied") return;
    const timer = setTimeout(() => setState("idle"), 1900);
    return () => clearTimeout(timer);
  }, [state]);
  return (
    <div className="copyBlock">
      <label className="label" htmlFor="copyUrl">{label}</label>
      <div className="copyLine">
        <input id="copyUrl" ref={input} readOnly value={origin + path} />
        <button className="btn primary" onClick={async () => {
          try { await navigator.clipboard.writeText(origin + path); setState("copied"); }
          catch { input.current?.select(); setState("manual"); }
        }}>{state === "copied" ? "Copied!" : plain ? "Copy" : "Copy link"}</button>
      </div>
      <small role="status">{state === "manual" ? "Selected. Press ⌘C or Ctrl+C to copy." : state === "copied" ? "Copied." : ""}</small>
    </div>
  );
}

export function Invite({ id }: { id: string }) {
  const study = useData<Study>(`/studies/${id}`);
  const { busy, error, run } = useAction();
  const [confirming, setConfirming] = useState(false);
  return (
    <Shell section="studies" width="mini">
      <Loader state={study}>{({ draft, invitePath, submitted, status }) => status !== "open" || !invitePath ? (
        <><Back href="/studies">My studies</Back><Title sub="Only a published, open study can be shared.">This study isn’t open.</Title><Go href={`/studies/${id}`}>View study</Go></>
      ) : (
        <>
          {submitted === 0 && <div className="signal">Study published</div>}
          <Title sub={draft.access === "public" ? "Public · Listed in Explore tests." : "Unlisted · Anyone with this link can join. It won’t appear in Explore tests."}>Invite your first testers.</Title>
          <div className="card stack pad">
            <div className="row"><Symbol icon={MousePointer2} /><div><h3>{draft.name}</h3><p>{draft.product}</p></div></div>
            <CopyLink label="Study link" path={invitePath} />
            <div className="pair"><Link className="btn" href={invitePath}>Preview invitation</Link><Link className="btn" href={`/studies/${id}`}>View study</Link></div>
          </div>
          <div className="card stack pad">
            <h3>Ready to share</h3>
            <p>Can you try {draft.product}? Take about {draft.minutes} minutes to show us what’s clear and what’s confusing. Stopping is fine. The reward is {draft.reward.toLocaleString("en-US")} test CKB for a documented attempt.</p>
            <TestnetNote />
          </div>
          <div className="stack tight">
            {confirming
              ? <div className="card stack pad">
                  <b>Turn off the current link?</b><p>Everyone you’ve shared it with will need the new one. People already taking part can finish.</p>
                  <div className="actions">
                    <button className="btn primary" disabled={busy} onClick={() => run(async () => { await api(`/studies/${id}/invite`, {}); setConfirming(false); await study.reload(); })}>Make a new link</button>
                    <button className="btn ghost" onClick={() => setConfirming(false)}>Cancel</button>
                  </div>
                </div>
              : <button className="link" style={{ alignSelf: "flex-start" }} onClick={() => setConfirming(true)}>Replace this link</button>}
            <ErrorText>{error}</ErrorText>
          </div>
        </>
      )}</Loader>
    </Shell>
  );
}
