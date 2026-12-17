"use client";

import { ArrowRight, Check, CircleHelp, Clock3, ExternalLink, TriangleAlert, WalletMinimal } from "lucide-react";
import Link from "next/link";
import QRCode from "qrcode";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { SHANNONS_PER_CKB } from "@frictionless/contracts";
import { api } from "../api.ts";
import { CopyLink } from "../studies/invite.tsx";
import { useSession } from "../session.tsx";
import { Back, ckb, ErrorText, Go, Line, Loading, Notice, Row, Shell, SignInNotice, TestnetNote, TextField, Title, useAction } from "../ui.tsx";
import type { Channel, FundsWallet } from "../wallet-types.ts";

type Money = { wallet: FundsWallet; address: string; onChain: bigint; canSend: bigint; canReceive: bigint; channels: Channel[] };
const show = (value: bigint) => `${ckb(value.toString())} CKB`;

/** "1250.5" to shannons. Returns null for anything that isn't a plain positive amount. */
export function toShannons(text: string): bigint | null {
  const match = /^(\d{1,9})(?:\.(\d{1,8}))?$/.exec(text.trim().replace(/,/g, ""));
  if (!match) return null;
  const value = BigInt(match[1]!) * SHANNONS_PER_CKB + BigInt((match[2] ?? "").padEnd(8, "0"));
  return value > 0n ? value : null;
}

/** A page that needs the person's wallet. It opens when they ask, because it's a large download. */
function MoneyPage({ title, sub, children }: { title: string; sub: string; children: (money: Money, refresh: () => Promise<void>) => ReactNode }) {
  const { user, connect, cancelConnect } = useSession();
  const { busy, error, run } = useAction();
  const [money, setMoney] = useState<Money | null>(null);
  const load = async (quiet = false) => {
    const wallet = await connect({ quiet });
    const [address, balances, channels] = await Promise.all([wallet.address(), wallet.balances(), wallet.channels()]);
    setMoney({ wallet, address, onChain: balances.wallet, canSend: balances.canSend, canReceive: balances.canReceive, channels });
  };
  // Opens by itself when that needs no sign-in window. The button is there for when it can't.
  const tried = useRef(false);
  useEffect(() => {
    if (!user?.payments || tried.current) return;
    tried.current = true;
    load(true).catch(() => {});
  });
  return (
    <Shell section="payments" width="mini moneyPage">
      {user === undefined ? <Loading /> : !user ? <SignInNotice /> : !user.payments ? (
        <Notice label="Payments" title="Not switched on yet." text="We’re still testing payments. You’ll be able to manage your funds here once they’re ready." icon={Clock3}><Go href="/payments">Back to payments</Go></Notice>
      ) : money ? children(money, load) : (
        <>
          <Back href="/payments">Payments</Back>
          <Title sub={sub}>{title}</Title>
          <div className="card stack pad">
            <p>Open your wallet to continue. We’ll show your balance before anything happens.</p>
            <button className="btn primary" disabled={busy} onClick={() => run(() => load())}>{busy ? "Opening your wallet…" : "Open wallet"}</button>
            {busy && <button className="btn ghost" onClick={cancelConnect}>Cancel</button>}
            <ErrorText>{error}</ErrorText>
          </div>
        </>
      )}
    </Shell>
  );
}

const Head = ({ title, sub, back = "/payments", label = "Payments" }: { title: string; sub: string; back?: string; label?: string }) => <><Back href={back}>{label}</Back><Title sub={sub}>{title}</Title></>;

function Qr({ text }: { text: string }) {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
  const size = modules.size;
  let path = "";
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (modules.get(y, x)) path += `M${x + 4} ${y + 4}h1v1h-1z`;
  return <svg className="qr" viewBox={`0 0 ${size + 8} ${size + 8}`} role="img" aria-label="QR code of your wallet address"><path fill="#fff" d={`M0 0h${size + 8}v${size + 8}H0z`} /><path fill="#131418" d={path} /></svg>;
}

export function AddFunds() {
  const { busy, error, run } = useAction();
  const [before, setBefore] = useState<bigint | null>(null);
  const [checked, setChecked] = useState(false);
  return (
    <MoneyPage title="Add funds" sub="Send only testnet CKB to your wallet.">{(money, refresh) => before !== null && money.onChain > before ? (
      <Notice label="Deposit confirmed" title="Funds received" text={`Your wallet balance is now ${show(money.onChain)}. Next, move some into your payment balance so you can pay testers.`} icon={Check}><Go href="/payments/setup">Set up to pay testers</Go><Link className="btn" href="/payments">View payments</Link></Notice>
    ) : (
      <>
        <Head title="Add funds" sub="Send only testnet CKB to your wallet." />
        <div className="card stack pad">
          <Qr text={money.address} />
          <CopyLink label="Wallet address" path={money.address} plain />
          <Row label="Balance now">{show(money.onChain)}</Row>
          <p>Never send real CKB here. Deposits usually take about a minute to arrive.</p>
          <a className="btn" href="https://faucet.nervos.org" target="_blank" rel="noopener noreferrer">Get free test CKB<ExternalLink aria-hidden="true" /></a>
          <small>Copy your address, paste it into the testnet faucet, then come back and check.</small>
          <button className="btn primary" disabled={busy} onClick={() => run(async () => { setBefore((old) => old ?? money.onChain); await refresh(); setChecked(true); })}>{busy ? "Checking…" : "Check deposit"}</button>
          {checked && !busy && <p role="status">Nothing new has arrived yet.</p>}
          <Link className="btn ghost" href="/payments">Cancel</Link>
          <ErrorText>{error}</ErrorText>
        </div>
      </>
    )}</MoneyPage>
  );
}

export function Withdraw() {
  const { busy, error, run } = useAction();
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [sent, setSent] = useState<bigint | null>(null);
  const value = toShannons(amount);
  return (
    <MoneyPage title="Withdraw" sub="Send funds from your wallet to a testnet CKB address.">{(money) => sent !== null ? (
      <Notice label="Withdrawal submitted" title="Waiting for confirmation." text={`Your withdrawal of ${show(sent)} is on the network. Don’t submit another withdrawal while this one is pending.`} icon={Clock3}><Go href="/payments">View payments</Go></Notice>
    ) : (
      <>
        <Head title="Withdraw" sub="Send funds from your wallet to a testnet CKB address." />
        <div className="card stack pad">
          <Row label="On-chain wallet">{show(money.onChain)}</Row>
          <TextField label="Recipient address" value={to} onChange={setTo} placeholder="ckt1…" />
          <TextField label="Amount in CKB" value={amount} onChange={setAmount} placeholder="0" error={amount && value === null ? "Enter an amount, such as 250 or 250.5" : value !== null && value > money.onChain ? "That’s more than your wallet holds." : undefined} />
          <p>You’ll see the full address and the exact fee before you approve. A confirmed transfer can’t be reversed.</p>
          <button className="btn primary" disabled={busy || value === null || value > money.onChain || !to.trim()} onClick={() => run(async () => { await money.wallet.withdraw(to.trim(), value!); setSent(value); })}>{busy ? "Waiting for your approval…" : "Review withdrawal"}<ArrowRight aria-hidden="true" /></button>
          <Link className="btn ghost" href="/payments">Cancel</Link>
          <ErrorText>{error}</ErrorText>
        </div>
      </>
    )}</MoneyPage>
  );
}

const RESERVE = 62n * SHANNONS_PER_CKB;

export function SetUpPayments() {
  const { user } = useSession();
  const { busy, error, run } = useAction();
  const [amount, setAmount] = useState("1000");
  const [result, setResult] = useState<"opening" | "reserve" | null>(null);
  const value = toShannons(amount);
  return (
    <MoneyPage title="Set up payments" sub="Move CKB from your wallet into a new payment channel.">{(money, refresh) => {
      const ready = money.channels.some((c) => c.status === "ready");
      const opening = money.channels.some((c) => c.status === "opening");
      if (result === "reserve") return <Notice label="Needs attention" title="Your channel opened." text="The separate fee reserve didn’t arrive. Your node may be unable to claim funds after a forced close. Don’t open another channel to retry." icon={TriangleAlert}><Go href="/payments">View payments</Go></Notice>;
      if (ready && result) return <Notice label="Transfer complete" title="Payments ready" text={`You can now pay testers. ${show(money.canSend)} is available to spend.`} icon={Check}><Go href="/studies">My studies</Go></Notice>;
      if (opening || result) return (
        <Notice label="Transfer pending" title="Preparing payments" text="Your payment channel is opening. You can leave this page while the network confirms the transfer." icon={Clock3}>
          <button className="btn primary" disabled={busy} onClick={() => run(async () => { setResult("opening"); await refresh(); })}>{busy ? "Checking…" : "Check status"}</button><Link className="btn" href="/payments">View payments</Link><ErrorText>{error}</ErrorText>
        </Notice>
      );
      const short = value !== null && value + RESERVE >= money.onChain;
      return (
        <>
          <Head title="Set up payments" sub="Move CKB from your wallet into a new payment channel." />
          <div className="card stack pad">
            <Row label="On-chain wallet">{show(money.onChain)}</Row>
            <Line />
            <TextField label="For paying testers, in CKB" value={amount} onChange={setAmount} error={value === null ? "Enter an amount, such as 1000" : value <= 100n * SHANNONS_PER_CKB ? "Enter more than 100 CKB. 100 of it stays in the channel as a deposit." : short ? "Leave room in your wallet for the reserve and fees." : undefined} />
            <Row label="Separate reserve, first time only">{show(RESERVE)}</Row>
            <details><summary>What is the reserve for?</summary><p>It covers the cost of recovering funds if the channel closes unexpectedly. It’s held separately from what you can spend.</p></details>
            <p>You may be asked to set a daily limit too. Check the final amounts and network fee before approving.</p>
            <button className="btn primary" disabled={busy || value === null || value <= 100n * SHANNONS_PER_CKB || short} onClick={() => run(async () => {
              if (user?.setup) await api("/me/setup", { kind: "pay", node: await money.wallet.nodeId() });
              const { reserveMissing } = await money.wallet.openChannel(value!);
              setResult(reserveMissing ? "reserve" : "opening");
              await refresh();
            })}>{busy ? "Waiting for your approval…" : "Review transfer"}<ArrowRight aria-hidden="true" /></button>
            <Link className="btn ghost" href="/payments">Cancel</Link>
            <ErrorText>{error}</ErrorText>
          </div>
          <TestnetNote />
        </>
      );
    }}</MoneyPage>
  );
}

export function ManagePayments() {
  return (
    <MoneyPage title="Payment balance" sub="The same Fiber channel can send and receive rewards across studies.">{(money) => (
      <>
        <Head title="Payment balance" sub="The same Fiber channel can send and receive rewards across studies." />
        <div className="card stack pad">
          <Row label="Available to pay testers">{show(money.canSend)}</Row>
          <Row label="Open channels">{money.channels.filter((c) => c.status === "ready").length}</Row>
          <Row label="Room to receive">{show(money.canReceive)}</Row>
          <Line />
          <p>Room to receive is how much others can send you, not money you own. Moving your balance back closes this channel and can take time.</p>
          <Link className="btn" href="/payments/how">How balances work<CircleHelp aria-hidden="true" /></Link>
          {money.channels.length > 0 && <Link className="btn" href="/payments/setup">Add more to pay testers<ArrowRight aria-hidden="true" /></Link>}
          {money.channels.length ? <Link className="btn" href="/payments/move">Move to wallet<ArrowRight aria-hidden="true" /></Link> : <Go href="/payments/setup">Set up payments</Go>}
        </div>
        <TestnetNote />
      </>
    )}</MoneyPage>
  );
}

export function MoveToWallet() {
  const { busy, error, run } = useAction();
  const [closed, setClosed] = useState(false);
  return (
    <MoneyPage title="Move to wallet" sub="This closes your payment channel and returns its full remaining balance to your wallet.">{(money) => {
      const channel = money.channels.find((c) => c.status === "ready");
      if (closed || (!channel && money.channels.some((c) => c.status === "closing"))) return <Notice label="Transfer pending" title="Moving funds to your wallet" text="The channel is closing. Your wallet balance will update once the network confirms the transfer." icon={Clock3}><Go href="/payments">View payments</Go></Notice>;
      if (!channel) return <Notice label="Payment balance" title="Nothing to move." text="You don’t have an open payment channel." icon={WalletMinimal}><Go href="/payments">View payments</Go></Notice>;
      return (
        <>
          <Head title="Move to wallet" sub="This closes your payment channel and returns its full remaining balance to your wallet." back="/payments/manage" label="Payment balance" />
          <div className="card stack pad">
            <Row label="Returning before fees">{show(channel.canSend)}</Row>
            <Row label="Destination">Your wallet</Row>
            <Line />
            <p>You won’t be able to use this channel to send or receive rewards. Finish any pending payments first.</p>
            <p>Once the network confirms the transfer, you can withdraw from your wallet.</p>
            <button className="btn primary" disabled={busy} onClick={() => run(async () => { await money.wallet.closeChannel(channel.id); setClosed(true); })}>{busy ? "Waiting for your approval…" : "Review channel closure"}<ArrowRight aria-hidden="true" /></button>
            <Link className="btn ghost" href="/payments/manage">Keep channel open</Link>
            <ErrorText>{error}</ErrorText>
          </div>
        </>
      );
    }}</MoneyPage>
  );
}
