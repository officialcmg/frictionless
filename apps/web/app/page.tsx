import { ArrowRight, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { AccountButton, Brand } from "../components/ui.tsx";

export default function Home() {
  return (
    <div className="page">
      <section className="landing">
        <header className="top">
          <Brand />
          <nav aria-label="Main"><a href="#solution">How it works</a><Link href="/explore">For testers</Link></nav>
          <div className="actions"><AccountButton plain /><Link className="btn ink" href="/studies">Run a test<ArrowUpRight aria-hidden="true" /></Link></div>
        </header>
        <main>
          <section className="hero">
            <div>
              <h1>You built it.<br />Can they<br /><em>use it?</em></h1>
              <p>Ask five people to try your product. See where they hesitate, what they expected, and what to fix.</p>
              <div className="row">
                <Link className="btn primary" href="/studies">Run a test<ArrowRight /></Link>
                <Link className="ghost" href="/explore">Earn by testing</Link>
              </div>
            </div>
            <div className="portrait" role="img" aria-label="A tester pauses to think. Maya, on a first attempt, asks: “Wait, is that a fee?”" />
          </section>
          <section className="chapter problem">
            <div>
              <div className="signal">01 &nbsp; / &nbsp; The problem</div>
              <h2>You see where they left. <em>Why did they leave?</em></h2>
              <p>Five people tried to set up payments. Three left at the same screen. Was it the amount, the wording, or a bug? Your funnel leaves you guessing.</p>
            </div>
            <div className="funnel">
              <div className="between"><b>First payment</b><small>Example funnel</small></div>
              {([["Started setup", 5], ["Reached funding", 5], ["Continued", 2]] as const).map(([label, count]) => (
                <div className="frow" key={label}>
                  <span>{label}</span>
                  <span className="dots" aria-hidden="true">{[0, 1, 2, 3, 4].map((i) => <i key={i} className={i >= count ? "lost" : ""} />)}</span>
                  <b>{count}</b>
                </div>
              ))}
              <div className="between drop"><b>3 people stopped here</b><em>Why?</em></div>
            </div>
          </section>
          <section className="chapter solution" id="solution">
            <div>
              <div className="signal">02 &nbsp; / &nbsp; The solution</div>
              <h2>Hear it in <em>their words.</em></h2>
              <p>Give people one task. They tell you what they expect, pin the exact spot where they hesitate, and explain why. Pay for a useful attempt even when they stop.</p>
              <Link className="btn" href="/sample">See the sample report<ArrowUpRight aria-hidden="true" /></Link>
            </div>
            <div className="slip">
              <div className="between"><b>Payment setup</b><small>Example attempt</small></div>
              <div className="hr" />
              <div className="between"><span>Channel funding</span><b><span className="under">1,000 CKB</span></b></div>
              <div className="between"><span>Network fee</span><b>0.0001 CKB</b></div>
              <div className="answer"><span className="avatar av1" aria-hidden="true">MA</span><div><b>Maya · First attempt</b><div className="quote">“I thought I’d lose the whole 1,000 CKB.”</div></div></div>
              <div className="fix"><b>What to change</b><p>Show how much stays spendable next to the actual fee.</p></div>
            </div>
          </section>
          <section className="steps">
            <h3><b>01</b>Give them a task</h3>
            <h3><b>02</b>See where they stop</h3>
            <h3><b>03</b>Test the fix</h3>
          </section>
        </main>
        <footer className="between wrap"><Brand /><Link className="btn ink" href="/studies">Run a test<ArrowUpRight /></Link></footer>
      </section>
    </div>
  );
}
