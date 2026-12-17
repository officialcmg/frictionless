"use client";

import { ArrowDownLeft, ArrowRight, ArrowUpRight, ChevronRight, CircleHelp, Clock3, Info, Layers, MessageCircle, Plus, Wallet } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { Earnings as EarningsData, Spending as SpendingData } from "@frictionless/contracts";
import { useSession } from "../session.tsx";
import { Back, ckb, ErrorText, Go, TestnetNote, Line, Loader, Notice, rewardLabel, Shell, SignInNotice, Title, useAction, useData } from "../ui.tsx";

const tabs = [["overview", "/payments", "Overview"], ["earnings", "/earnings", "Earnings"], ["spending", "/payments/spending", "Study spending"]] as const;
export const Amount = ({ value, sign = "" }: { value: string | null; sign?: string }) =>
  value === null ? <div className="hidden-amount">Not shown yet</div> : <div className="amt">{sign}{ckb(value)} <span>CKB</span></div>;

function Hub({ tab, children }: { tab: (typeof tabs)[number][0]; children: ReactNode }) {
  const { user } = useSession();
  return (
    <Shell section="payments" width="slim hub">
      <div className="mhead"><Title>Payments</Title><Link className="backlink" href="/payments/how">How balances work<CircleHelp aria-hidden="true" /></Link></div>
      <nav className="tabs mtabs" aria-label="Payments">
        {tabs.map(([key, href, label]) => <Link key={key} href={href} className={key === tab ? "active" : ""} aria-current={key === tab ? "page" : undefined}>{label}</Link>)}
      </nav>
      {user === null ? <SignInNotice inside /> : children}
      <small className="footnote">CKB Testnet · Test balances have no monetary value.</small>
    </Shell>
  );
}

function Movement({ href, icon, credit, title, text, value }: { href: string; icon: ReactNode; credit?: boolean; title: string; text: string; value: string }) {
  return (
    <Link className="movement" href={href}>
      <span className={`mi ${credit ? "credit" : ""}`}>{icon}</span>
      <span className="mtext"><b>{title}</b><small>{text}</small></span>
      <span className={`mval ${credit ? "credit" : ""}`}>{value}</span>
      <ChevronRight aria-hidden="true" />
    </Link>
  );
}

const Reward = ({ reward: r, paying }: { reward: EarningsData["rewards"][number]; paying: boolean }) => (
  <Movement href={r.state === "in_review" ? `/earnings?review=${r.attemptId}&kind=${r.kind}` : `/attempts/${r.attemptId}${r.kind === "follow_up" ? "/follow-up" : ""}`} credit={r.state === "received"} icon={r.state === "received" ? <ArrowDownLeft aria-hidden="true" /> : <Clock3 aria-hidden="true" />}
    title={r.studyName} text={`${r.kind === "follow_up" ? "Follow-up" : "Test reward"} · ${!paying && r.state === "owed" ? "Accepted · Waiting for payment" : rewardLabel[r.state]}`} value={`${r.state === "received" ? "+" : ""}${ckb(r.amount)} CKB`} />
);
const Spent = ({ study: s }: { study: SpendingData["studies"][number] }) => (
  <Movement href={`/studies/${s.id}/payouts`} icon={<ArrowUpRight aria-hidden="true" />} title={s.name} text={`${s.paidCount} paid · ${s.awaiting} awaiting approval`} value={`${ckb(s.paid)} CKB paid`} />
);

export function Overview() {
  const { user, connect, cancelConnect } = useSession();
  const earnings = useData<EarningsData>("/me/earnings");
  const spending = useData<SpendingData>("/me/spending");
  const { busy, error, run } = useAction();
  const [balances, setBalances] = useState<{ wallet: bigint; canSend: bigint; canReceive: bigint } | null>(null);
  const show = () => run(async () => setBalances(await (await connect()).balances()));
  const button = (
    <>
      <button className="btn" disabled={busy || !user} onClick={show}>{busy ? "Opening your wallet…" : balances ? "Refresh" : "Show balance"}</button>
      {busy && <button className="btn ghost" onClick={cancelConnect}>Cancel</button>}
    </>
  );
  return (
    <Hub tab="overview">
      <div className="pair moneygrid">
        <section className="card mtile walletblue">
          <div className="mcap"><Wallet aria-hidden="true" />On-chain wallet</div><Amount value={balances ? balances.wallet.toString() : null} />
          <p>Your CKB on the network. Funds already in Fiber are shown separately.</p><div className="actions">{balances && user?.payments ? <><Link className="btn primary" href="/payments/add">Add funds<Plus aria-hidden="true" /></Link><Link className="btn" href="/payments/withdraw">Withdraw<ArrowUpRight aria-hidden="true" /></Link></> : button}</div>
        </section>
        <section className="card mtile">
          <div className="mcap"><Layers aria-hidden="true" />Payment balance</div><Amount value={balances ? balances.canSend.toString() : null} />
          <p>Your spendable Fiber balance. Receiving a reward adds to it. Paying a tester reduces it.</p>
          {balances && user?.payments && <div className="actions">{balances.canSend > 0n || balances.canReceive > 0n ? <Link className="btn" href="/payments/manage">Manage funds<ArrowRight aria-hidden="true" /></Link> : <><Link className="btn" href="/payments/setup">Set up to pay testers</Link>{user.setup && <Link className="btn" href="/payments/receive">Set up to be paid</Link>}</>}</div>}
        </section>
      </div>
      <ErrorText>{error}</ErrorText>
      <h3>Recent activity</h3>
      <Loader state={earnings}>{(e) => <Loader state={spending}>{(s) => e.rewards.length || s.studies.length ? (
        <div className="card">{e.rewards.slice(0, 4).map((r) => <Reward key={r.attemptId + r.kind} reward={r} paying={Boolean(user?.payments)} />)}{s.studies.slice(0, 3).map((study) => <Spent key={study.id} study={study} />)}</div>
      ) : <div className="card stack pad"><p>Your payments and rewards will appear here.</p></div>}</Loader>}</Loader>
    </Hub>
  );
}

export function Earnings({ review, kind }: { review?: string; kind?: string }) {
  const { user } = useSession();
  const earnings = useData<EarningsData>("/me/earnings");
  if (review && user) return (
    <Shell section="payments" width="mini moneyPage">
      <Back href="/earnings">Earnings</Back>
      <Loader state={earnings}>{(e) => {
        const reward = e.rewards.find(r => r.attemptId === review && r.kind === kind);
        if (!reward || reward.state !== "in_review") return (
          <><Title>Check your latest earnings</Title><Go href="/earnings">View earnings</Go></>
        );
        const follow = reward.kind === "follow_up";
        return <>
          <Title sub={reward.studyName + (follow ? " · Follow-up" : " · Test attempt")}>In review</Title>
          <div className="card stack pad">
            <Amount value={reward.amount} />
            <p>{follow ? "The researcher is reviewing your reply. This reward hasn’t been added to your funds yet." : "The researcher will review your feedback. Your reward will be added to your payment balance once paid."}</p>
            <Go href="/earnings">View earnings</Go>
          </div>
          <TestnetNote />
        </>;
      }}</Loader>
    </Shell>
  );
  return (
    <Hub tab="earnings">
      <Loader state={earnings}>{(e) => (
        <>
          <section className="card msummary three">
            <div><div className="mcap">Rewards received</div><Amount value={e.received} /></div>
            <div><div className="mcap">Accepted, not paid yet</div><Amount value={e.owed} /></div>
            <div><div className="mcap">In review</div><Amount value={e.inReview} /></div>
          </section>
          <div className="howline"><Info aria-hidden="true" /><p>{user?.payments ? "Received rewards increase your payment balance." : "Payments are still being tested, so accepted rewards can’t be paid out yet. They stay on this list as owed to you."}</p></div>
          {e.questions.length > 0 && <><h3>Optional questions for you</h3><div className="card">{e.questions.map((q) =>
            <Movement key={q.attemptId} href={`/attempts/${q.attemptId}/follow-up`} icon={<MessageCircle aria-hidden="true" />} title={q.studyName} text="The researcher has one more question" value={`${ckb(q.amount)} CKB`} />)}</div></>}
          <h3>Your rewards</h3>
          {e.rewards.length
            ? <div className="card">{e.rewards.map((r) => <Reward key={r.attemptId + r.kind} reward={r} paying={Boolean(user?.payments)} />)}</div>
            : <Notice inside label="Earnings" title="Nothing here yet." text="Take a test and your reward will show up here." icon={Wallet}><Link className="btn primary" href="/explore">Explore tests</Link></Notice>}
        </>
      )}</Loader>
    </Hub>
  );
}

export function Spending() {
  const spending = useData<SpendingData>("/me/spending");
  return (
    <Hub tab="spending">
      <Loader state={spending}>{(s) => (
        <>
          <section className="card msummary">
            <div><div className="mcap">Paid to testers</div><Amount value={s.paid} /></div>
            <div><div className="mcap">Not paid yet</div><Amount value={s.needsApproval} /></div>
          </section>
          <h3>By study</h3>
          {s.studies.length ? <div className="card">{s.studies.map((study) => <Spent key={study.id} study={study} />)}</div> : <div className="card stack pad"><p>Payments to testers will appear here.</p></div>}
        </>
      )}</Loader>
    </Hub>
  );
}

export function HowBalancesWork() {
  return (
    <Shell section="payments" width="mini moneyPage">
      <Back href="/payments">Payments</Back>
      <Title sub="The two balances are separate. Neither amount includes the other.">How balances work</Title>
      <div className="card stack pad">
        <h3>On-chain wallet</h3><p>Deposits arrive here. Withdrawals leave from here. Both need network confirmation.</p><Line />
        <h3>Payment balance</h3><p>Rewards you receive increase this balance. You can pay testers from it without opening a new channel for every payment. Closing a channel returns its remaining funds to your on-chain wallet after fees and confirmation.</p><Line />
        <h3>Receiving a reward</h3><p>You never need to deposit to qualify for a test.</p>
        <details><summary>Who operates the payment service?</summary><p><a className="link" href="https://ckbkeyway.dev" target="_blank" rel="noopener noreferrer">CKB Keyway</a> operates the hosted Fiber node and controls its node keys. You review transfers before approval.</p></details>
        <Link className="btn" href="/payments">Back to payments</Link>
      </div>
    </Shell>
  );
}
