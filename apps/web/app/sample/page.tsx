import type { Metadata } from "next";
import Link from "next/link";
import { Brand } from "../../components/ui.tsx";

export const metadata: Metadata = { title: "Sample report" };

export default function Sample() {
  return (
    <div className="page">
      <header className="top sampleTop"><Brand /><span className="badge cool">Sample report</span><Link className="btn ink" href="/studies">Run a test</Link></header>
      <main className="main slim stack gap">
        <div className="signal" style={{ textTransform: "none" }}>CKB Keyway &nbsp; / &nbsp; First payment</div>
        <div className="stack tight"><h1>Three people thought they’d lose 1,000 CKB.</h1><p className="sub">Five first-time users tried to prepare a payment. Three stopped at channel funding.</p></div>
        <div className="pair">
          <div className="card stack pad"><div className="number">3 of 5</div><h3>Stopped at funding</h3></div>
          <div className="card stack pad"><div className="number">2 of 5</div><h3>Ready to continue</h3></div>
        </div>
        <div className="banner"><div className="stack"><h2>Separate the fee from the balance.</h2><p>Show what stays spendable and what leaves the wallet. Then test the change with five new people.</p></div></div>
        <small>Illustrative study · Small samples describe these sessions only.</small>
      </main>
    </div>
  );
}
