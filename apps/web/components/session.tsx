"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import type { Me } from "@frictionless/contracts";
import { api, messageOf } from "./api.ts";
import type { WalletProps, WalletStep } from "./wallet.tsx";

type Session = {
  /** undefined while we're still checking. */
  user: Me["user"] | undefined;
  opening: boolean;
  message: string;
  signIn: () => void;
  signOut: () => void;
};

const Context = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(Context);
  if (!session) throw new Error("useSession needs SessionProvider");
  return session;
}

export function SessionProvider({ children }: { children: ReactNode }) {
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
  const run = useCallback(async (kind: WalletStep["kind"]) => {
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
  }, []);

  const signIn = useCallback(() => void run("sign-in"), [run]);

  const signOut = useCallback(async () => {
    setMessage("");
    try {
      // End our own session first. It must not depend on the wallet loading.
      await api<Me>("/auth/logout", {});
    } catch (error) {
      setMessage(messageOf(error));
      return;
    }
    setUser(null);
    await run("sign-out");
  }, [run]);

  const onSignedIn = useCallback((me: Me) => { setUser(me.user); setMessage(""); }, []);

  return (
    <Context value={{ user, opening, message, signIn, signOut }}>
      {children}
      {Wallet && step && <Wallet step={step} onSignedIn={onSignedIn} onProblem={setMessage} />}
    </Context>
  );
}
