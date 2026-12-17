"use client";

import { Check, Clock3, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Attempt, Payment } from "@frictionless/contracts";
import { SetupProgress, useAccountSetup } from "./account-setup.tsx";
import { api } from "./api.ts";
import { useSession } from "./session.tsx";
import { ckb, ErrorText, Line, Loader, Row, TestnetNote, personName, useAction, useData } from "./ui.tsx";
import type { FundsWallet, PaymentWallet, Quote } from "./wallet-types.ts";

export function Modal({ label, close, children }: { label: string; close: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return (
    <dialog ref={dialog} className="modal" aria-label={label} onCancel={(event) => { event.preventDefault(); close(); }}>
      <div className="stack">{children}</div>
    </dialog>
  );
}

/** Loads one reward's payment, and checks again while the other person has something to do. */
function usePayment(rewardId: string, changed?: () => void) {
  const payment = useData<Payment>(`/rewards/${rewardId}`);
  const state = payment.data?.state;
  const { reload } = payment;
  useEffect(() => {
    if (!state || state === "received") return;
    const timer = setInterval(() => { if (document.visibilityState === "visible") void reload(); }, state === "sending" || state === "sent" ? 2_500 : 8_000);
    return () => clearInterval(timer);
  }, [state, reload]);
  const previous = useRef(state);
  useEffect(() => {
    if (previous.current && state && previous.current !== state) changed?.();
    previous.current = state ?? previous.current;
  }, [state, changed]);
  return payment;
}

/** Runs something with the person's wallet, with a way out if they close KeyWay's window. */
function useWalletAction(reload: () => Promise<void>) {
  const { connect, cancelConnect } = useSession();
  const { busy, error, run } = useAction();
  const [opening, setOpening] = useState(false);
  const start = (work: (wallet: FundsWallet) => Promise<void>) => run(async () => {
    setOpening(true);
    try {
      const wallet = await connect();
      setOpening(false);
      await work(wallet);
    } finally {
      setOpening(false);
      await reload();
    }
  });
  const extras = <>{opening && <button className="btn ghost" onClick={cancelConnect}>Cancel</button>}<ErrorText>{error}</ErrorText></>;
  return { busy, opening, start, extras };
}

export function PayReward({ rewardId, changed }: { rewardId: string; changed: () => void }) {
  const payment = usePayment(rewardId, changed);
  return <Loader state={payment}>{(p) => <PayBody payment={p} reload={payment.reload} />}</Loader>;
}

function PayBody({ payment: p, reload }: { payment: Payment; reload: () => Promise<void> }) {
  const { busy, opening, start, extras } = useWalletAction(reload);
  const [review, setReview] = useState<{ quote: Quote; answer: (yes: boolean) => void } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const who = personName({ name: p.name, number: p.participant });
  const amount = ckb(p.amount);
  const limit = BigInt(p.maxFee);

  const report = (status: "succeeded" | "failed") => api(`/rewards/${p.rewardId}/report`, { paymentHash: p.paymentHash, status });
  const check = async (wallet: PaymentWallet) => {
    const status = await wallet.sentStatus(p.paymentHash!);
    if (status === "succeeded") return void await report(status);
    // The tester's wallet turned the request off, and this wallet never sent anything. Nothing can arrive now.
    if (status === "failed" || (status === "unknown" && p.missing)) await report("failed");
    if (status === "unknown" && p.missing) throw new Error(`The payment never left your wallet. ${who} needs to send a new request.`);
    if (status === "failed") throw new Error(`The payment didn't go through, and no CKB left your balance. ${who} needs to send a new request.`);
    if (status === "unknown") throw new Error(`Your wallet has no record of this payment yet. Don't pay again. ${who} can check whether it arrived.`);
  };

  // Looks the payment up without being asked, for example after a reload in the middle of sending.
  const { connect } = useSession();
  const looked = useRef("");
  useEffect(() => {
    const key = `${p.paymentHash} ${p.missing}`;
    if (p.state !== "sending" || busy || looked.current === key) return;
    looked.current = key;
    connect({ quiet: true }).then(check).then(reload, () => reload());
  });

  const pay = () => start(async (wallet) => {
    const invoice = await wallet.read(p.invoice!);
    if (!invoice.testnetCkb || invoice.amount !== BigInt(p.amount) || invoice.paymentHash !== p.paymentHash) {
      throw new Error("This payment request doesn't match the reward, so nothing was sent. Ask the tester for a new one.");
    }
    let approved = false;
    try {
      await wallet.pay(p.invoice!, limit, p.viaNode, async (quote) => {
        // The wallet's final numbers must match what we're about to show.
        if (quote.asset !== "ckb" || quote.amount !== p.amount || BigInt(quote.fee) > limit) throw new Error("The amount or fee changed, so nothing was sent. Please try again.");
        const yes = await new Promise<boolean>((answer) => setReview({ quote, answer }));
        try {
          if (!yes) return false;
          setConfirming(true);
          // From here the server treats the money as possibly sent, and refuses any other attempt.
          await api(`/rewards/${p.rewardId}/send`, { paymentHash: p.paymentHash, fee: quote.fee });
          approved = true;
          return true;
        } finally { setReview(null); setConfirming(false); }
      });
    } catch (problem) {
      if (!approved) throw problem instanceof Error && /not approved/i.test(problem.message) ? new Error("Cancelled. No payment was sent.") : problem;
      // The wallet's answer got lost. Look the payment up instead of guessing.
    }
    await check(wallet);
  });

  return (
    <>
      {p.state === "needs_invoice" && p.paymentHash && <>
        <span className="badge warn"><Clock3 aria-hidden="true" />Invoice expired</span>
        <h3>{who} needs a new invoice.</h3>
        <p>The previous request expired before payment started. {who} can create a new one in Earnings without repeating the study.</p>
        <button className="btn primary" disabled={busy} onClick={reload}>Check for a new invoice</button>
      </>}
      {p.state === "needs_invoice" && !p.paymentHash && <><span className="badge"><Clock3 aria-hidden="true" />Waiting for {who}</span><p>You owe {amount} test CKB. {who} needs to open Earnings and get ready to be paid. You’ll be able to pay here after that.</p></>}
      {p.state === "ready" && <><button className="btn primary" disabled={busy} onClick={pay}>{opening ? "Opening your wallet…" : busy ? "Checking the fee…" : `Pay ${amount} test CKB`}</button><p className="small">You’ll see the exact fee before anything is sent.</p></>}
      {p.state === "sending" && <><span className="badge warn"><Clock3 aria-hidden="true" />Checking payment…</span><p>We’re checking whether {who} received {amount} test CKB. You can leave this page safely. Don’t pay again.{p.missing && ` ${who} says it never arrived.`}</p><button className="btn" disabled={busy} onClick={() => start(check)}>{busy ? "Checking…" : "Check status"}</button></>}
      {p.state === "sent" && <><span className="badge ok"><Check aria-hidden="true" />Sent</span><p>Your wallet says {amount} test CKB was sent. We’ll mark it paid as soon as it’s confirmed.</p></>}
      {p.state === "received" && <><span className="badge ok"><Check aria-hidden="true" />Paid</span><h3>{who} received {amount} test CKB.</h3><p>The payment is confirmed.</p></>}
      {extras}
      {review && (
        <Modal label={`Pay ${who}?`} close={() => !confirming && review.answer(false)}>
          <div className="between"><h2>Pay {who}?</h2><button className="btn ghost" aria-label="Close" disabled={confirming} onClick={() => review.answer(false)}><X aria-hidden="true" /></button></div>
          <p>{p.studyName}</p>
          <div className="number">{amount} test CKB</div>
          <Row label="To">{who}{review.quote.payee && ` · …${review.quote.payee.slice(-4)}`}</Row>
          <Row label="Estimated routing fee">{ckb(review.quote.fee)} CKB</Row>
          <Row label="Maximum fee">{ckb(p.maxFee)} CKB</Row>
          <Line />
          <Row label="Maximum total">{ckb((BigInt(p.amount) + limit).toString())} CKB</Row>
          <TestnetNote />
          <button className="btn primary" disabled={confirming} onClick={() => review.answer(true)}>{confirming ? "Sending…" : "Confirm payment"}</button>
          <button className="btn ghost" disabled={confirming} onClick={() => review.answer(false)}>Cancel</button>
        </Modal>
      )}
    </>
  );
}

/**
 * Once work is sent in, makes the payment request ahead of time, so the researcher can pay the moment they accept.
 * If it can't, nothing is lost: the tester gets the button later instead.
 */
export function usePreparedRequest(attempt: Attempt, reload: () => Promise<void>) {
  const { user, connect } = useSession();
  const tried = useRef("");
  const { id, status, rewardId, prepared, followUp } = attempt;
  const extra = followUp?.state === "replied" && !followUp.rewardId && !prepared.followUp;
  const kind = !user?.payments || status !== "submitted" ? null : !rewardId && !prepared.attempt ? "attempt" : extra ? "follow_up" : null;
  const amount = kind === "attempt" ? attempt.reward : followUp?.reward;
  useEffect(() => {
    if (!kind || !amount || tried.current === kind) return;
    tried.current = kind;
    (async () => {
      const wallet = await connect({ quiet: true });
      await api(`/attempts/${id}/payment-request`, { kind, ...await wallet.request(BigInt(amount)) });
      await reload();
    })().catch(() => {});
  }, [kind, amount, id, connect, reload]);
}

export function ReceiveReward({ rewardId, changed }: { rewardId: string; changed: () => void }) {
  const payment = usePayment(rewardId, changed);
  return <Loader state={payment}>{(p) => <ReceiveBody payment={p} reload={payment.reload} />}</Loader>;
}

function ReceiveBody({ payment: p, reload }: { payment: Payment; reload: () => Promise<void> }) {
  const { busy, opening, start, extras } = useWalletAction(reload);
  const amount = ckb(p.amount);
  const report = (status: "succeeded" | "failed") => api(`/rewards/${p.rewardId}/report`, { paymentHash: p.paymentHash, status });

  const { user } = useSession();
  const { stage, getReady } = useAccountSetup();
  const prepare = () => start(async (wallet) => {
    if (user?.setup) await getReady(wallet, BigInt(p.amount));
    await api(`/rewards/${p.rewardId}/invoice`, await wallet.request(BigInt(p.amount)));
  });
  const check = () => start(async (wallet) => {
    const status = await wallet.receivedStatus(p.paymentHash!);
    if (status === "paid") await report("succeeded");
    else if (status === "closed") await report("failed");
    else throw new Error(status === "arriving" ? "It's arriving now. Check again in a minute." : "It hasn't arrived yet. Your reward is still owed to you.");
  });
  const restart = () => start(async (wallet) => {
    if (await wallet.receivedStatus(p.paymentHash!) === "paid") return void await report("succeeded");
    if (!(await wallet.cancel(p.paymentHash!))) throw new Error("This payment is still arriving, so it can't be replaced. Check again in a minute.");
    await report("failed");
    // Once it may have been sent, the researcher's wallet has to agree that it never left.
    if (p.state !== "ready") return;
    await api(`/rewards/${p.rewardId}/invoice`, await wallet.request(BigInt(p.amount)));
  });
  // Does the same as the button, without being asked, when the wallet can open quietly.
  const { connect } = useSession();
  const tried = useRef("");
  useEffect(() => {
    if (p.state === "ready" || p.state === "received" || tried.current === p.state) return;
    tried.current = p.state;
    (async () => {
      const wallet = await connect({ quiet: true });
      if (p.state === "needs_invoice") await api(`/rewards/${p.rewardId}/invoice`, await wallet.request(BigInt(p.amount)));
      else if (await wallet.receivedStatus(p.paymentHash!) === "paid") await report("succeeded");
      else return;
      await reload();
    })().catch(() => {});
  });
  const label = (text: string) => (opening ? "Opening your wallet…" : busy ? "Checking…" : text);

  if (stage) return <SetupProgress stage={stage} then="the researcher can pay you" />;
  return (
    <>
      {p.state === "needs_invoice" && p.paymentHash && <>
        <span className="badge warn">Invoice expired</span>
        <h3>Request your reward again.</h3>
        <p>The previous request expired before payment started. You’re still owed {amount} test CKB.</p>
        <button className="btn primary" disabled={busy} onClick={prepare}>{label("Create new invoice")}</button>
      </>}
      {p.state === "needs_invoice" && !p.paymentHash && <><p>Your attempt was accepted. Get ready to receive {amount} test CKB, then the researcher can pay you. You don’t need to add any money.</p><button className="btn primary" disabled={busy} onClick={prepare}>{label("Get ready to be paid")}</button></>}
      {p.state === "ready" && <><span className="badge ok"><Check aria-hidden="true" />Ready to be paid</span><p>You don’t need to do anything else. It arrives as soon as the researcher pays, and you can close this page.</p><button className="btn ghost" disabled={busy} onClick={restart}>{busy ? label("") : "Make a new request"}</button></>}
      {(p.state === "sending" || p.state === "sent") && <>
        <span className="badge warn"><Clock3 aria-hidden="true" />{p.state === "sent" ? "The researcher says it was sent" : "Payment on its way"}</span>
        <p>This page updates by itself when {amount} test CKB arrives. You can also check now.</p>
        <button className="btn primary" disabled={busy} onClick={check}>{label("Check my balance")}</button>
        {p.missing ? <p><b>We’ve told the researcher it never arrived.</b> As soon as their wallet confirms that, you can be paid again. It’s still owed to you.</p>
          : <button className="btn ghost" disabled={busy} onClick={restart}>It never arrived</button>}
      </>}
      {p.state === "received" && <><div className="amt">+{amount} <span>CKB</span></div><span className="badge ok"><Check aria-hidden="true" />Received</span><p>It’s in your payment balance.</p></>}
      {extras}
    </>
  );
}
