"use client";

import { ChevronRight, Globe, LogOut, Mail, Pencil, UserRound, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "../api.ts";
import { Modal } from "../payments.tsx";
import { useSession } from "../session.tsx";
import { ErrorText, Loading, Shell, SignInNotice, Title, useAction } from "../ui.tsx";

export function Account() {
  const { user, signOut, setName } = useSession();
  const router = useRouter();
  const [draft, setDraft] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  return (
    <Shell section="account" width="mini account">
      <Title>Account</Title>
      {user === undefined ? <Loading /> : !user ? <SignInNotice /> : (
        <>
          <section className="card settings">
            <div className="setting"><span><UserRound aria-hidden="true" />Display name</span><b><button className="editv" onClick={() => setDraft(user.name ?? "")}>{user.name ?? "Add a name"}<Pencil aria-hidden="true" /></button></b></div>
            <div className="setting"><span><Globe aria-hidden="true" />Network</span><b>CKB Testnet</b></div>
            <div className="setting"><span><Mail aria-hidden="true" />Sign-in</span><b>Email</b></div>
          </section>
          <Link className="card jump" href="/payments">
            <span className="symbol"><Wallet aria-hidden="true" /></span><span><b>Payments</b><small>Balances, earnings and study spending</small></span><ChevronRight aria-hidden="true" />
          </Link>
          <div className="signrow"><button className="btn signout" onClick={() => { signOut(); router.push("/"); }}>Sign out<LogOut aria-hidden="true" /></button></div>
        </>
      )}
      {draft !== null && (
        <Modal label="Display name" close={() => setDraft(null)}>
          <h2>Display name</h2>
          <label htmlFor="nickname">How you appear in studies</label>
          <input id="nickname" className="field" maxLength={32} autoComplete="off" value={draft} onChange={(e) => setDraft(e.target.value)} />
          <ErrorText>{error}</ErrorText>
          <div className="actions">
            <button className="btn primary" disabled={busy} onClick={() => run(async () => { setName((await api<{ name: string }>("/me/name", { name: draft }, "PUT")).name); setDraft(null); })}>Save changes</button>
            <button className="btn" onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </Modal>
      )}
    </Shell>
  );
}
