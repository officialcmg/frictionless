"use client";

import { MousePointer2, Scan } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { Listing } from "@frictionless/contracts";
import { ckb, deviceName, Line, Loader, Notice, Shell, Symbol, TestnetNote, Title, useData } from "../ui.tsx";

export function Explore() {
  const listings = useData<Listing[]>("/explore");
  const [device, setDevice] = useState("all");
  const [time, setTime] = useState("99");
  return (
    <Shell section="explore">
      <Title sub="Pick something you’ve never tried. Tell the team what you see.">Explore tests</Title>
      <Loader state={listings}>{(all) => {
        const shown = all.filter((s) => (device === "all" || s.device === device || s.device === "any") && s.minutes <= Number(time));
        if (!all.length) return <Notice inside label="Explore tests" title="No public studies right now." text="Check back soon, or open a study link someone has sent you." icon={Scan} />;
        return (
          <>
            <div className="actions">
              <select className="btn" aria-label="Device" value={device} onChange={(e) => setDevice(e.target.value)}><option value="all">All devices</option><option value="desktop">Desktop</option><option value="mobile">Phone</option></select>
              <select className="btn" aria-label="Time needed" value={time} onChange={(e) => setTime(e.target.value)}><option value="99">Any length</option><option value="5">5 minutes or less</option><option value="10">10 minutes or less</option></select>
            </div>
            {!shown.length && <p>No studies match. Try a different device or time.</p>}
            <div className="flow">
              {shown.map((s) => (
                <div className="card tile" key={s.id}>
                  <div className="between"><Symbol icon={MousePointer2} /><span className="badge">{s.minutes} min · {deviceName[s.device]}</span></div>
                  <div className="signal">{s.product}</div>
                  <h3>{s.name}</h3>
                  <p className="prewrap">{s.task.length > 160 ? `${s.task.slice(0, 157)}…` : s.task}</p>
                  <div className="wide"><Line /></div>
                  <div className="between"><b>{ckb(s.reward)} test CKB</b><Link className={s.full ? "btn" : "btn primary"} href={`/s/${s.id}`}>{s.full ? "Full" : "View test"}</Link></div>
                </div>
              ))}
            </div>
            <TestnetNote />
          </>
        );
      }}</Loader>
    </Shell>
  );
}
