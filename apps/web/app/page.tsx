import { ArrowRight, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { HomeMotion } from "../components/home-motion.tsx";
import { Brand, SiteHeader } from "../components/ui.tsx";
import "./home.css";

const vars = (values: Record<string, string | number>) => values as CSSProperties;
const people = [1, 2, 3, 4, 5];
const funnel = [["Started setup", 5], ["Reached funding", 5], ["Continued", 2]] as const;
const loop = ["Give them a task", "See where they stop", "Test the fix"];

/* eslint-disable @next/next/no-img-element -- small local pictures, sized in CSS */
const Face = ({ n, className = "" }: { n: number; className?: string }) => <img className={className} src={`/home/t${n}.webp`} alt="" width={144} height={144} loading="lazy" />;
const Window = ({ title, note, children }: { title: string; note: string; children: React.ReactNode }) => (
  <div className="win">
    <div className="winbar" aria-hidden="true"><i /><i /><i /></div>
    <div className="between winhead"><b>{title}</b><small>{note}</small></div>
    {children}
  </div>
);

export default function Home() {
  return (
    <div className="page">
      <section className="home">
        <SiteHeader />
        <main>
          {/* Scene 1 · The question */}
          <section className="s1">
            <div className="s1-stage">
              <img className="s1-photo" src="/home/hero.webp" alt="A tester pauses to think while trying a product." width={1800} height={1012} fetchPriority="high" />
              <figure className="s1-quote f" style={vars({ "--k": -14 })}>
                <img src="/home/maya.webp" alt="" width={160} height={160} />
                <figcaption><b>Maya</b> · First attempt</figcaption>
                <blockquote>“Wait, is that a fee?”</blockquote>
              </figure>
              <span className="s1-pin f" style={vars({ "--k": 20 })} aria-hidden="true">1</span>
              <svg className="s1-stamp f" style={vars({ "--k": -24 })} viewBox="0 0 120 120" aria-hidden="true">
                <defs><path id="ring" d="M60 60m-44 0a44 44 0 1 1 88 0a44 44 0 1 1-88 0" /></defs>
                <circle cx="60" cy="60" r="58" />
                <text><textPath href="#ring">one screen · one task · five people · </textPath></text>
                <path className="cursor" d="M50 44 74 55l-10 4 6 9-6 3-6-9-7 8z" />
              </svg>
            </div>
            <div className="s1-copy">
              <h1><span>You built it.</span><span>Can they</span><em>use it?</em></h1>
              <p>Ask five people to try your product. See where they hesitate, what they expected, and what to fix.</p>
              <div className="row">
                <Link className="btn primary" href="/studies">Run a test<ArrowRight /></Link>
                <Link className="btn second" href="/explore">Earn by testing</Link>
              </div>
              <div className="five" aria-hidden="true">{people.map((n) => <Face key={n} n={n} />)}<svg viewBox="0 0 70 30"><path d="M3 22C18 4 40 4 62 14m-9-8 10 8-12 5" /></svg></div>
            </div>
          </section>
          <div className="ticker" aria-hidden="true">
            <div>{[0, 1].map((copy) => <span key={copy}>{loop.map((step, i) => <span key={step}><b>0{i + 1}</b>{step}<i>✦</i></span>)}{loop.map((step, i) => <span key={step + 2}><b>0{i + 1}</b>{step}<i>✦</i></span>)}</span>)}</div>
          </div>

          {/* Scene 2 · The friction */}
          <section className="s2" data-scene>
            <div className="s2-copy">
              <div className="signal">01 &nbsp; / &nbsp; The problem</div>
              <h2>You see where they left. <em>Why did they leave?</em></h2>
              <p>Five people tried to set up payments. Three left at the same screen. Was it the amount, the wording, or a bug? Your funnel leaves you guessing.</p>
            </div>
            <div className="route" data-progress>
              <div className="rail" aria-hidden="true" />
              {funnel.map(([label, count], i) => (
                <div className="station" key={label} style={vars({ "--at": i })}>
                  <div className="winbar" aria-hidden="true"><i /><i /><i /></div>
                  <div className="between"><span>{i === 0 ? <><small>Example funnel · First payment</small><br /></> : null}{label}</span><b>{count}</b></div>
                </div>
              ))}
              <div className="tokens" aria-hidden="true">
                {people.map((n, i) => <span key={n} className={i > 1 ? "token lost" : "token"} style={vars({ "--i": i, "--stop": i > 1 ? 0.5 : 1 })}><Face n={n} /></span>)}
              </div>
              <div className="stopnote"><b>3 people stopped here</b><em>Why?</em></div>
            </div>
          </section>
          <div className="join" aria-hidden="true" />

          {/* Scene 3 · The insight */}
          <section className="s3" id="solution" data-scene>
            <div className="s3-copy">
              <div className="signal">02 &nbsp; / &nbsp; The solution</div>
              <h2>Hear it in <em>their words.</em></h2>
              <p>Give people one task. They tell you what they expect, pin the exact spot where they hesitate, and explain why. Pay for a useful attempt even when they stop.</p>
              <Link className="btn" href="/sample">See the sample report<ArrowUpRight aria-hidden="true" /></Link>
            </div>
            <div className="insight tilt">
              <Window title="Payment setup" note="Example attempt">
                <div className="between line1"><span>Channel funding</span><b><span className="under">1,000 CKB<i className="spot" aria-hidden="true">1</i></span></b></div>
                <div className="between"><span>Network fee</span><b>0.0001 CKB</b></div>
              </Window>
              <div className="isteps" role="group" aria-label="Example attempt">
                {["Expect", "Pin", "Explain"].map((label, i) => <button key={label} type="button" data-go={i} aria-pressed={i === 0}><b>{i + 1}</b>{label}</button>)}
              </div>
              <div className="ipanels" aria-live="polite">
                <div className="answer" data-panel="0"><img src="/home/maya.webp" alt="" width={160} height={160} /><div><b>Maya · First attempt</b><div className="quote">“Wait, is that a fee?”</div></div></div>
                <div className="answer" data-panel="1"><span className="spot" aria-hidden="true">1</span><div><b>Channel funding · 1,000 CKB</b><div className="quote">3 people stopped here</div></div></div>
                <div className="answer" data-panel="2"><img src="/home/maya.webp" alt="" width={160} height={160} /><div><b>Maya · First attempt</b><div className="quote">“I thought I’d lose the whole 1,000 CKB.”</div></div></div>
              </div>
            </div>
          </section>

          {/* Scene 4 · The transformation */}
          <section className="s4" data-scene>
            <div className="compare tilt" style={vars({ "--x": "50%" })}>
              <div className="pane before">
                <span className="tag">Before</span>
                <Window title="Payment setup" note="Example attempt">
                  <div className="between"><span>Channel funding</span><b>1,000 CKB</b></div>
                  <div className="between"><span>Network fee</span><b>0.0001 CKB</b></div>
                </Window>
              </div>
              <div className="pane after" aria-hidden="true">
                <span className="tag">After</span>
                <Window title="Payment setup" note="Example attempt">
                  <div className="between"><span>Channel funding</span><b><small className="hint">stays spendable</small><span className="under">1,000 CKB</span></b></div>
                  <div className="between"><span>Network fee</span><b><small className="hint">actual fee</small>0.0001 CKB</b></div>
                </Window>
              </div>
              <span className="handle" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m9 7-5 5 5 5m6-10 5 5-5 5" /></svg></span>
              <input type="range" min={0} max={100} defaultValue={50} aria-label="Compare the screen before and after the change" />
            </div>
            <div className="s4-copy">
              <div className="signal">What to change</div>
              <h2><em>Show how much stays spendable</em> next to the actual fee.</h2>
              <svg className="scribble" viewBox="0 0 220 60" aria-hidden="true"><path d="M214 12C150 2 60 8 18 40m-6-16 4 18 18-4" /></svg>
            </div>
          </section>
          <div className="join" aria-hidden="true" />

          {/* Scene 5 · The complete loop */}
          <section className="s5" data-scene>
            <svg className="orbit" viewBox="0 0 400 400" aria-hidden="true">
              <circle cx="200" cy="200" r="168" />
              <path className="arrow" d="m196 24 14 8-14 8M352 290l-2 16-15-6M52 300l-13-9 12-11" />
              <g className="hub"><circle cx="200" cy="200" r="62" /><path d="M187 233a36 36 0 1 1 41-36" /><path className="fill" d="m187 187 48 22-19 7 12 17-12 7-12-19-12 17z" /></g>
            </svg>
            <div className="riders" aria-hidden="true">{people.map((n, i) => <span key={n} style={vars({ "--i": i })}><Face n={n} /></span>)}</div>
            {loop.map((step, i) => <h3 key={step} className={`node n${i + 1}`}><b>0{i + 1}</b>{step}</h3>)}
          </section>

          {/* Two ways in */}
          <section className="doors" data-scene>
            <Link className="door build" href="/studies"><span className="veil" /><span className="label">Run a test<ArrowUpRight aria-hidden="true" /></span></Link>
            <Link className="door earn" href="/explore"><span className="veil" /><span className="label">Earn by testing<ArrowUpRight aria-hidden="true" /></span></Link>
          </section>
        </main>
        <footer className="between wrap"><Brand /><Link className="btn ink" href="/studies">Run a test<ArrowUpRight /></Link></footer>
        <HomeMotion />
      </section>
    </div>
  );
}
