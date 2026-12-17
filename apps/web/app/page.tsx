import { ArrowRight, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { LandingMotion } from "../components/landing-motion.tsx";
import { Brand, SiteHeader } from "../components/ui.tsx";

const at = (i: number, row = 0) => ({ "--i": i, "--r": row }) as CSSProperties;

export default function Home() {
  return (
    <div className="page">
      <section className="landing">
        <SiteHeader />
        <main>
          {/* One line runs through the page, from the first question to the fix. */}
          <svg className="thread" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path d="M21 30.5 C 21 36, 60 32.5, 78 36 L 78 52 C 78 56, 50 54, 50 58 L 50 96" />
          </svg>
          <section className="hero">
            <div>
              <h1>You built it.<br />Can they<br /><em>use it?</em></h1>
              <p>Ask five people to try your product. See where they hesitate, what they expected, and what to fix.</p>
              <div className="row">
                <Link className="btn primary" href="/studies">Run a test<ArrowRight /></Link>
                <Link className="btn second" href="/explore">Earn by testing</Link>
              </div>
            </div>
            <div className="portrait" role="img" aria-label="A tester pauses to think. Maya, on a first attempt, asks: “Wait, is that a fee?”" />
            <div className="decor" aria-hidden="true">
              <svg className="d star" viewBox="0 0 64 64"><path d="M32 2c2 14 6 22 30 30-24 8-28 16-30 30-2-14-6-22-30-30 24-8 28-16 30-30z" /></svg>
              <span className="d chip">{[0, 1, 2, 3, 4].map((i) => <i key={i} className={i > 1 ? "lost" : ""} />)}</span>
              <span className="d spot" />
              <span className="d ring" />
              <svg className="d spark" viewBox="0 0 40 40"><path d="M6 20h9M25 20h9M20 6v9M20 25v9" /></svg>
            </div>
          </section>
          <section className="chapter problem" data-scene>
            <div>
              <div className="signal">01 &nbsp; / &nbsp; The problem</div>
              <h2>You see where they left. <em>Why did they leave?</em></h2>
              <p>Five people tried to set up payments. Three left at the same screen. Was it the amount, the wording, or a bug? Your funnel leaves you guessing.</p>
            </div>
            <div className="funnel tilt">
              <div className="between"><b>First payment</b><small>Example funnel</small></div>
              {([["Started setup", 5], ["Reached funding", 5], ["Continued", 2]] as const).map(([label, count], row) => (
                <div className="frow" key={label}>
                  <span>{label}</span>
                  <span className="dots" aria-hidden="true">{[0, 1, 2, 3, 4].map((i) => <i key={i} style={at(i, row)} className={i >= count ? "lost" : ""} />)}</span>
                  <b>{count}</b>
                </div>
              ))}
              <div className="between drop"><b>3 people stopped here</b><em>Why?</em></div>
            </div>
          </section>
          <section className="chapter solution" id="solution" data-scene>
            <div>
              <div className="signal">02 &nbsp; / &nbsp; The solution</div>
              <h2>Hear it in <em>their words.</em></h2>
              <p>Give people one task. They tell you what they expect, pin the exact spot where they hesitate, and explain why. Pay for a useful attempt even when they stop.</p>
              <Link className="btn" href="/sample">See the sample report<ArrowUpRight aria-hidden="true" /></Link>
            </div>
            <div className="slip tilt">
              <div className="between"><b>Payment setup</b><small>Example attempt</small></div>
              <div className="hr" />
              <div className="between"><span>Channel funding</span><b><span className="under">1,000 CKB<i className="marker" aria-hidden="true" /></span></b></div>
              <div className="between"><span>Network fee</span><b>0.0001 CKB</b></div>
              <div className="answer"><span className="avatar av1" aria-hidden="true">MA</span><div><b>Maya · First attempt</b><div className="quote">“I thought I’d lose the whole 1,000 CKB.”</div></div></div>
              <div className="fix"><b>What to change</b><p>Show how much stays spendable next to the actual fee.</p></div>
            </div>
          </section>
          <section className="steps" data-scene>
            <h3><b>01</b>Give them a task</h3>
            <h3><b>02</b>See where they stop</h3>
            <h3><b>03</b>Test the fix</h3>
          </section>
        </main>
        <footer className="between wrap">
          <Brand />
          <div className="actions">
            <Link className="btn second" href="/explore">Earn by testing</Link>
            <Link className="btn ink" href="/studies">Run a test<ArrowUpRight /></Link>
          </div>
        </footer>
        <LandingMotion />
      </section>
    </div>
  );
}
