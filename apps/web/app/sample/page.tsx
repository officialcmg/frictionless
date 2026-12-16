import { ArrowUpRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "../../components/ui.tsx";

export const metadata: Metadata = { title: "Sample report" };

const rows = [["Channel funding", "1,000 CKB"], ["Fee reserve", "62 CKB"], ["Network fee", "0.0001 CKB"], ["Network", "CKB testnet"]] as const;

export default function Sample() {
  return (
    <div className="page">
      <SiteHeader />
      <main className="main stack gap">
        <div className="stack tight">
          <div className="row wrap"><span className="badge cool">Sample report</span><span className="signal" style={{ textTransform: "none" }}>CKB Keyway &nbsp; / &nbsp; First payment</span></div>
          <h1>Three people thought they’d lose 1,000 CKB.</h1>
          <p className="sub">Five first-time users tried to prepare a payment. Three stopped at channel funding.</p>
        </div>
        <div className="two sticky">
          <div className="stage">
            <span className="badge">The screen they saw</span>
            <div className="mock">
              <h2>Activate payments?</h2>
              {rows.map(([label, value]) => <div className="between" key={label}><span>{label}</span><b>{value}</b></div>)}
              <p>This moves testnet CKB into a payment channel. A normal close returns your side to your own account.</p>
              <div className="choice" aria-hidden="true"><span>Cancel</span><span>Activate</span></div>
              <span className="pin" style={{ left: "96.5%", top: "27%" }} aria-hidden="true">1</span>
              <span className="pin" style={{ left: "35%", top: "27%" }} aria-hidden="true">2</span>
            </div>
          </div>
          <div className="stack">
            <section className="card stack pad">
              <div className="signal">01 &nbsp; / &nbsp; Finding</div>
              <h2>3 of 5 mistook funding for a fee.</h2>
              <p>All three stopped at the same amount. Two others continued.</p>
              <div className="hr" />
              <div className="quote">“I think the 1,000 CKB will be charged as a fee.”</div>
              <div className="row"><span className="avatar av1" aria-hidden="true">MA</span><small>Maya · First impression · Pin 1</small></div>
              <div className="hr" />
              <h3>What to try next</h3>
              <p>Show the amount that stays available to spend next to the actual network fee.</p>
            </section>
            <section className="card pad tally">
              <div><div className="number">3 of 5</div><p>Stopped at funding</p></div>
              <div><div className="number">2 of 5</div><p>Ready to continue</p></div>
            </section>
          </div>
        </div>
        <div className="sampleBand">
          <div><h2>See what stops your own users.</h2><p>One screen, one task, five people. You only pay for useful attempts.</p></div>
          <Link className="btn" href="/studies">Run a test<ArrowUpRight aria-hidden="true" /></Link>
        </div>
        <small>An illustrative study. Small samples describe those sessions only.</small>
      </main>
    </div>
  );
}
