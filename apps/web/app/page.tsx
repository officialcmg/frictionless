import { ArrowRight, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { Boat, Booth, Buoy, Gate, Lighthouse, Palm, Pine, Vault } from "../components/home-art.tsx";
import { HomeMotion } from "../components/home-motion.tsx";
import { Brand, SiteHeader } from "../components/ui.tsx";
import "./home.css";

const vars = (values: Record<string, string | number>) => values as CSSProperties;
const people = [1, 2, 3, 4, 5];
const funnel = [["Started setup", 5], ["Reached funding", 5], ["Continued", 2]] as const;
const loop = ["Give them a task", "See where they stop", "Test the fix"];
/** Where each island sits on the chart, and the course the boat sails past them. */
const isles = [[560, 470], [1300, 880], [2090, 600], [2850, 1030]] as const;
const buoys = [[330, 900], [860, 1050], [1640, 1030], [1830, 700], [2480, 1150]] as const;
const clouds = [[300, 250, 260], [1050, 420, 200], [1750, 1250, 280], [2500, 520, 220]] as const;
const route = "M120 860 C 300 780 420 740 560 720 S 1020 1190 1300 1130 S 1830 800 2090 850 S 2620 1340 2850 1280";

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
        {/* A short arrival: five testers are dealt onto the table, then the page lifts in. Purely visual, and it never blocks a click. */}
        <div className="intro" aria-hidden="true">
          {people.map((n, i) => <span className="icard" key={n} style={vars({ "--i": i })}><Face n={n} /><b>0{n}</b></span>)}
          <div className="icore">
            <svg viewBox="0 0 120 120"><circle className="dial" cx="60" cy="60" r="50" /><circle cx="60" cy="60" r="38" /><path className="needle" d="M47 40 80 55l-13 5 8 12-8 4-8-12-9 11z" /></svg>
            <em>Loading</em><span className="pct" />
          </div>
        </div>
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

          {/* Scene 2 · The voyage: five people sail the funnel, and three are left behind */}
          <section className="voyage" data-voyage>
            <div className="vstage">
              <div className="world" aria-hidden="true">
                <div className="plane">
                  <div className="sea" />
                  <svg className="lane" viewBox="0 0 3200 1800" width={3200} height={1800}>
                    <path className="lane-bg" d={route} />
                    <path className="lane-go" d={route} pathLength={1} />
                  </svg>
                  {funnel.map(([label, count], i) => (
                    <div className={`isle i${i + 1}`} key={label} style={{ left: isles[i]![0], top: isles[i]![1] }}>
                      <i /><i /><i />
                      <span className="art bld">{[<Booth key="b" />, <Vault key="v" />, <Gate key="g" />][i]}</span>
                      <span className="art tree">{i === 1 ? <Pine /> : <Palm />}</span><span className="art tree t2"><Pine /></span><span className="art tree t3"><Palm /></span>
                      <div className="sign up"><div className="winbar"><i /><i /><i /></div><b>{label}</b><span>{count}</span></div>
                    </div>
                  ))}
                  <div className="isle i4" style={{ left: isles[3]![0], top: isles[3]![1] }}>
                    <i /><i /><i />
                    <span className="lamp" />
                    <span className="art bld tower"><Lighthouse /></span>
                    <span className="art tree"><Pine /></span><span className="art tree t2"><Pine /></span>
                  </div>
                  <div className="strand up" style={{ left: isles[1]![0] - 150, top: isles[1]![1] + 40 }}>{[3, 4, 5].map((n) => <span key={n}><Face n={n} /></span>)}</div>
                  {buoys.map(([x, y]) => <span className="art buoy" key={x} style={{ left: x, top: y }}><Buoy /></span>)}
                  {clouds.map(([x, y, w]) => <span className="cloud" key={x} style={{ left: x, top: y, width: w }} />)}
                  <div className="boat"><span /></div>
                  <span className="art ship"><Boat /></span>
                  <div className="crew up">{people.map((n) => <Face key={n} n={n} />)}</div>
                </div>
              </div>
              <div className="vtitle">
                <div className="signal">01 &nbsp; / &nbsp; The problem</div>
                <h2>You see where they left. <em>Why did they leave?</em></h2>
              </div>
              <div className="vcards">
                <article data-at="1"><small>Example funnel · First payment</small><h3>Started setup</h3><b className="big">5</b><p>Five people tried to set up payments.</p></article>
                <article data-at="2"><small>Example funnel · First payment</small><h3>Reached funding</h3><b className="big">5</b><p>Three left at the same screen.</p></article>
                <article data-at="3" className="why"><h3>3 people stopped here</h3><em>Why?</em><p>Was it the amount, the wording, or a bug?</p></article>
                <article data-at="4"><small>Example funnel · First payment</small><h3>Continued</h3><b className="big">2</b><p>Your funnel leaves you guessing.</p></article>
                <article data-at="5" className="sol">
                  <div className="signal">02 &nbsp; / &nbsp; The solution</div>
                  <h3>Hear it in <em>their words.</em></h3>
                  <div className="row"><img src="/home/maya.webp" alt="" width={160} height={160} loading="lazy" /><div><small>Maya · First attempt</small><div className="quote">“Wait, is that a fee?”</div></div></div>
                </article>
              </div>
              <div className="chart" role="group" aria-label="Example funnel">
                {[["Started setup", 0.26], ["Reached funding", 0.5], ["Continued", 0.83], ["The solution", 0.99]].map(([label, at], i) => <button key={label} type="button" data-jump={at} data-for={[1, 2, 4, 5][i]}>{label}</button>)}
              </div>
            </div>
          </section>

          {/* Scene 3 · Three statements, one line running through them */}
          <section className="manifesto" id="solution">
            <div className="thread" aria-hidden="true" />
            <article className="stmt" data-scene data-n="I">
              <div className="stmt-copy">
                <div className="count">I &nbsp;/&nbsp; III</div>
                <h2>{loop[0]}.</h2>
                <p>Give people one task. Pay for a useful attempt even when they stop.</p>
                <Link className="btn" href="/sample">See the sample report<ArrowUpRight aria-hidden="true" /></Link>
              </div>
              <div className="taskcard tilt">
                <Window title="Payment setup" note="Example attempt">
                  <div className="quote">One screen, one task, five people.</div>
                  <div className="five" aria-hidden="true">{people.map((n) => <Face key={n} n={n} />)}</div>
                </Window>
              </div>
            </article>
            <article className="stmt flip" data-scene data-n="II">
              <div className="stmt-copy">
                <div className="count">II &nbsp;/&nbsp; III</div>
                <h2>{loop[1]}.</h2>
                <p>They tell you what they expect, pin the exact spot where they hesitate, and explain why.</p>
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
            </article>
            <article className="stmt" data-scene data-n="III">
              <div className="stmt-copy">
                <div className="count">III &nbsp;/&nbsp; III</div>
                <h2>{loop[2]}.</h2>
                <p><b>What to change</b> Show how much stays spendable next to the actual fee.</p>
              </div>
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
            </article>
          </section>

          {/* Scene 4 · Night: the loop glows, and the question comes back */}
          <section className="night" data-scene>
            <p className="echo">You built it. <em>Can they use it?</em></p>
            <div className="loop tilt">
              <div className="halo" aria-hidden="true" />
              <svg className="orbit" viewBox="0 0 400 400" aria-hidden="true">
                <circle cx="200" cy="200" r="168" />
                <g className="hub"><path d="M187 233a36 36 0 1 1 41-36" /><path className="fill" d="m187 187 48 22-19 7 12 17-12 7-12-19-12 17z" /></g>
              </svg>
              <div className="riders" aria-hidden="true">{people.map((n, i) => <span key={n} style={vars({ "--i": i })}><Face n={n} /></span>)}</div>
              {loop.map((step, i) => <h3 key={step} className={`node n${i + 1}`}><b>0{i + 1}</b>{step}</h3>)}
            </div>
            <div className="doors">
              <Link className="door build" href="/studies"><span className="veil" /><span className="label">Run a test<ArrowUpRight aria-hidden="true" /></span></Link>
              <Link className="door earn" href="/explore"><span className="veil" /><span className="label">Earn by testing<ArrowUpRight aria-hidden="true" /></span></Link>
            </div>
          </section>
        </main>
        <footer className="between wrap"><Brand /><Link className="btn ink" href="/studies">Run a test<ArrowUpRight /></Link></footer>
        <HomeMotion />
      </section>
    </div>
  );
}
