"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import type { Me } from "@frictionless/contracts";
import { api, messageOf } from "./api.ts";
import type { FundsWallet, WalletProps, WalletStep } from "./wallet-types.ts";

type Session = {
  /** undefined while we're still checking. */
  user: Me["user"] | undefined;
  opening: boolean;
  message: string;
  signIn: () => void;
  signOut: () => void;
  /** Opens the person's own wallet for a payment step. Rejects if it can't open or they cancel. */
  connect: (options?: { /** For work nobody asked for right now: never interrupts, and never shows a sign-in window. */ quiet?: boolean }) => Promise<FundsWallet>;
  cancelConnect: () => void;
  setName: (name: string) => void;
};

const NOT_LOADED = "The wallet didn't load. Check your connection and try again.";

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
  const load = useCallback(async () => {
    const { default: Loaded } = await import("wallet-entry");
    setWallet(() => Loaded);
  }, []);

  const run = useCallback(async (kind: "sign-in" | "sign-out") => {
    setMessage("");
    setOpening(true);
    try {
      await load();
      setStep({ kind, attempt: ++attempts.current });
    } catch {
      setMessage(NOT_LOADED);
    } finally {
      setOpening(false);
    }
  }, [load]);

  const waiting = useRef<((error: Error) => void) | null>(null);
  const cancelConnect = useCallback(() => { waiting.current?.(new Error("Cancelled. Nothing was sent.")); waiting.current = null; }, []);
  const identity = user?.identity;
  const connect = useCallback(async ({ quiet = false } = {}) => {
    if (!identity) throw new Error("Sign in to continue.");
    if (quiet && waiting.current) throw new Error("The wallet is busy.");
    cancelConnect();
    await load().catch(() => { throw new Error(NOT_LOADED); });
    return new Promise<FundsWallet>((resolve, reject) => {
      waiting.current = reject;
      setStep({ kind: "connect", attempt: ++attempts.current, identity, quiet, done: (wallet) => { waiting.current = null; resolve(wallet); }, fail: (error) => { waiting.current = null; reject(error); } });
    });
  }, [identity, load, cancelConnect]);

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
    <Context value={{ setName: (name) => setUser((old) => (old ? { ...old, name } : old)), user, opening, message, signIn, signOut, connect, cancelConnect }}>
      {children}
      {Wallet && step && <Wallet step={step} onSignedIn={onSignedIn} onProblem={setMessage} />}
    </Context>
  );
}
