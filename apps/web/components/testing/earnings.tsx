"use client";

import { ArrowDownLeft, ChevronRight, Clock3, Info, Wallet } from "lucide-react";
import Link from "next/link";
import type { Earnings as Data } from "@frictionless/contracts";
import { ckb, Loader, Notice, rewardLabel, Shell, TestnetNote, Title, useData } from "../ui.tsx";

const Amount = ({ value }: { value: string }) => <div className="amt">{ckb(value)} <span>CKB</span></div>;

export function Earnings() {
  const earnings = useData<Data>("/me/earnings");
  return (
    <Shell section="earnings" width="slim">
      <Title sub="Rewards for the tests you’ve taken.">Earnings</Title>
      <Loader state={earnings}>{(e) => !e.rewards.length ? (
        <Notice label="Earnings" title="Nothing here yet." text="Take a test and your reward will show up here." icon={Wallet}><Link className="btn primary" href="/explore">Explore tests</Link></Notice>
      ) : (
        <>
          <section className="card msummary three">
            <div><div className="mcap">Received</div><Amount value={e.received} /></div>
            <div><div className="mcap">Accepted, not paid yet</div><Amount value={e.owed} /></div>
            <div><div className="mcap">In review</div><Amount value={e.inReview} /></div>
          </section>
          <div className="howline"><Info aria-hidden="true" /><p>Payments are still being tested, so accepted rewards can’t be paid out yet. They stay on this list as owed to you.</p></div>
          <h3>Your rewards</h3>
          <div className="card">
            {e.rewards.map((r) => (
              <Link className="movement" key={r.attemptId} href={`/attempts/${r.attemptId}`}>
                <span className={`mi ${r.state === "received" ? "credit" : ""}`}>{r.state === "received" ? <ArrowDownLeft aria-hidden="true" /> : <Clock3 aria-hidden="true" />}</span>
                <span className="mtext"><b>{r.studyName}</b><small>{r.product} · {rewardLabel[r.state]}</small></span>
                <span className={`mval ${r.state === "received" ? "credit" : ""}`}>{r.state === "received" && "+"}{ckb(r.amount)} CKB</span>
                <ChevronRight aria-hidden="true" />
              </Link>
            ))}
          </div>
          <TestnetNote />
        </>
      )}</Loader>
    </Shell>
  );
}
