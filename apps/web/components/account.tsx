"use client";

import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import type { Me } from "@frictionless/contracts";
import { api } from "./api.ts";
import type { WalletProps, WalletStep } from "./wallet.tsx";

export function Account() {
  const [user, setUser] = useState<Me["user"]>();
  const [Wallet, setWallet] = useState<ComponentType<WalletProps>>();
  const [step, setStep] = useState<WalletStep>();
  const [opening, setOpening] = useState(false);
  const [message, setMessage] = useState("");
  const attempts = useRef(0);

  useEffect(() => {
    api<Me>("/me").then((me) => setUser(me.user), () => setUser(null));
  }, []);

  // The wallet SDK is about 16 MB and needs a browser, so it loads only when someone signs in or out.
  const run = async (kind: WalletStep["kind"]) => {
    setMessage("");
    setOpening(true);
    try {
      const { default: Loaded } = await import("./wallet.tsx");
      setWallet(() => Loaded);
      setStep({ kind, attempt: ++attempts.current });
    } catch {
      setMessage("The wallet didn't load. Check your connection and try again.");
    } finally {
      setOpening(false);
    }
  };

  const signOut = async () => {
    setMessage("");
    try {
      // End our own session first. It must not depend on the wallet loading.
      await api<Me>("/auth/logout", {});
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We couldn't sign you out. Please try again.");
      return;
    }
    setUser(null);
    await run("sign-out");
  };

  const onSignedIn = useCallback((me: Me) => { setUser(me.user); setMessage(""); }, []);

  return (
    <div className="account">
      <span role="status">{message}</span>
      {user
        ? <button className="btn" onClick={signOut}>Sign out</button>
        : <button className="btn" onClick={() => run("sign-in")} disabled={user === undefined || opening}>
            {opening ? "Opening…" : "Sign in"}
          </button>}
      {Wallet && step && <Wallet step={step} onSignedIn={onSignedIn} onProblem={setMessage} />}
    </div>
  );
}
