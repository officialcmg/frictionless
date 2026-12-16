"use client";

import { KeyWayProvider, friendlyKeyWayError, useCkbWallet, useKeyWay } from "@ckb-keyway/react";
import { useEffect, useRef } from "react";
import type { ChallengeResponse, Me } from "@frictionless/contracts";
import { api } from "./api.ts";

export type WalletStep = { kind: "sign-in" | "sign-out"; attempt: number };
export type WalletProps = {
  step: WalletStep;
  onSignedIn: (me: Me) => void;
  onProblem: (message: string) => void;
};

// Payments need their own review screen. Until that exists, refuse every one.
const refusePayment = async () => false;

export default function Wallet(props: WalletProps) {
  return (
    <KeyWayProvider
      appId={process.env.NEXT_PUBLIC_KEYWAY_APP_ID!}
      appName="Frictionless"
      theme="light"
      approveFiberPayment={refusePayment}
    >
      <Steps {...props} />
    </KeyWayProvider>
  );
}

function Steps({ step, onSignedIn, onProblem }: WalletProps) {
  const { ready, authenticated, login, logout } = useKeyWay();
  const { signer, status, error } = useCkbWallet();
  const opened = useRef(0);
  const finished = useRef(0);

  useEffect(() => {
    if (!ready || finished.current === step.attempt) return;

    if (step.kind === "sign-out") {
      finished.current = step.attempt;
      if (authenticated) logout().catch(() => onProblem("You're signed out of Frictionless, but your wallet is still signed in. Please try again."));
      return;
    }

    if (!authenticated) {
      if (opened.current !== step.attempt) {
        opened.current = step.attempt;
        login();
      }
      return;
    }

    if (status === "error") {
      finished.current = step.attempt;
      onProblem(friendlyKeyWayError(error?.message ?? "Your wallet didn't load."));
      return;
    }
    if (!signer) return;

    finished.current = step.attempt;
    (async () => {
      const challenge = await api<ChallengeResponse>("/auth/challenge", {});
      const { signature, identity, signType } = await signer.signMessage(challenge.message);
      onSignedIn(await api<Me>("/auth/verify", { nonce: challenge.nonce, signature: { signature, identity, signType } }));
    })().catch((problem: unknown) => {
      onProblem(friendlyKeyWayError(problem instanceof Error ? problem.message : "We couldn't sign you in. Please try again."));
    });
  }, [ready, authenticated, signer, status, error, step, login, logout, onSignedIn, onProblem]);

  return null;
}
