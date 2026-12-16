"use client";

import { ArrowLeft, ArrowRight, ArrowUpRight, LoaderCircle, LogIn, TriangleAlert, UserRound, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { SHANNONS_PER_CKB, type RewardState } from "@frictionless/contracts";
import { api, ApiError, messageOf } from "./api.ts";
import { useSession } from "./session.tsx";

/** Shannons, as a decimal string, to CKB for people. */
export function ckb(shannons: string): string {
  const value = BigInt(shannons);
  const fraction = (value % SHANNONS_PER_CKB).toString().padStart(8, "0").replace(/0+$/, "");
  return (value / SHANNONS_PER_CKB).toLocaleString("en-US") + (fraction && `.${fraction}`);
}

export const deviceName = { desktop: "Desktop", mobile: "Phone", any: "Any device" } as const;
export const rewardLabel: Record<RewardState, string> = {
  in_review: "In review", needs_reply: "Needs your reply", owed: "Accepted · Get ready to be paid", ready: "Accepted · Waiting for payment", sending: "Payment on its way", received: "Received",
};

export function Brand() {
  return (
    <Link className="brand" href="/">
      <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M15 32A15 15 0 1 1 32 17" stroke="currentColor" strokeWidth="3.5" />
        <path d="M15 13L35 22L27 25L32 32L27 35L22 27L17 34Z" fill="currentColor" />
      </svg>
      frictionless
    </Link>
  );
}

export function AccountButton({ plain = false }: { plain?: boolean }) {
  const { user, opening, message, signIn, signOut } = useSession();
  return (
    <div className="accountBar">
      <span role="status" className={message ? "status danger" : "sr"}>{message}</span>
      {user
        ? <button className={plain ? "plain" : "btn"} onClick={signOut}>Sign out</button>
        : <button className={plain ? "plain" : "btn"} onClick={signIn} disabled={user === undefined || opening}>{opening ? "Opening…" : "Sign in"}</button>}
    </div>
  );
}

const sections = [["studies", "/studies", "My studies"], ["explore", "/explore", "Explore tests"], ["payments", "/payments", "Payments"]] as const;
export type Section = (typeof sections)[number][0];

export const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((part) => [...part][0]).join("").toUpperCase();
/** A tester as researchers see them. */
export const personName = (person: { name: string | null; number: number }) => person.name ?? `Participant ${person.number}`;
export const Avatar = ({ person }: { person: { name: string | null; number: number } }) =>
  <span className={`avatar av${(person.number - 1) % 3}`} aria-hidden="true">{person.name ? initials(person.name) : person.number}</span>;

function HeaderAccount({ selected }: { selected: boolean }) {
  const { user, message } = useSession();
  if (!user) return <AccountButton />;
  return (
    <>
      <span role="status" className={message ? "status danger" : "sr"}>{message}</span>
      <Link className={`userbtn ${selected ? "selected" : ""}`} href="/account" aria-label="Account"><span className="avatar">{user.name ? initials(user.name) : <UserRound aria-hidden="true" />}</span></Link>
    </>
  );
}

export function Shell({ section, width = "", children }: { section?: Section | "account"; width?: "" | "slim" | "mini" | "slim hub" | "mini moneyPage" | "mini account"; children: ReactNode }) {
  return (
    <div className="page">
      <header className="top">
        <Brand />
        <nav aria-label="Main">
          {sections.map(([key, href, label]) => (
            <Link key={key} href={href} className={key === section ? "active" : ""} aria-current={key === section ? "page" : undefined}>{label}</Link>
          ))}
        </nav>
        <div className="grow" />
        <span className="badge cool">Testnet</span>
        <HeaderAccount selected={section === "account"} />
      </header>
      <main className={`main stack gap ${width}`}>{children}</main>
    </div>
  );
}

/** The plainer header used while someone is in the middle of something. */
/** The header for pages anyone can see. Same size and position as the signed-in one. */
export function SiteHeader() {
  const { user } = useSession();
  return (
    <header className="top siteTop">
      <Brand />
      <nav aria-label="Main"><Link href="/#solution">How it works</Link><Link href="/explore">For testers</Link></nav>
      <div className="grow" />
      <div className="actions">
        {user ? <HeaderAccount selected={false} /> : <AccountButton plain />}
        <Link className="btn ink" href="/studies">Run a test<ArrowUpRight aria-hidden="true" /></Link>
      </div>
    </header>
  );
}

export function FocusShell({ title, exit, children }: { title: string; exit: ReactNode; children: ReactNode }) {
  return (
    <div className="page">
      <header className="top focusTop"><Brand /><b className="desktop">{title}</b>{exit}</header>
      {children}
    </div>
  );
}

export function Title({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return <div className="stack tight"><h1>{children}</h1>{sub && <p className="sub">{sub}</p>}</div>;
}

export const Row = ({ label, children }: { label: ReactNode; children: ReactNode }) => <div className="between"><span>{label}</span><b>{children}</b></div>;
export const Line = () => <div className="hr" />;
export const TestnetNote = () => <small>Testnet CKB has no monetary value.</small>;
export const Back = ({ href, children }: { href: string; children: ReactNode }) => <Link className="backlink" href={href}><ArrowLeft />{children}</Link>;
export const Go = ({ href, children }: { href: string; children: ReactNode }) => <Link className="btn primary" href={href}>{children}<ArrowRight /></Link>;

export function Symbol({ icon: Icon }: { icon: LucideIcon }) {
  return <div className="symbol"><Icon aria-hidden="true" /></div>;
}

/** `inside` is for pages that already have their own title: a smaller heading, and no repeated label. */
export function Notice({ label, title, text, icon, inside = false, children }: { inside?: boolean; label: string; title: string; text: ReactNode; icon: LucideIcon; children?: ReactNode }) {
  return (
    <div className="card stack pad center mt gap">
      <Symbol icon={icon} />
      {!inside && <div className="signal">{label}</div>}
      {inside ? <div className="stack tight"><h2>{title}</h2><p className="sub">{text}</p></div> : <Title sub={text}>{title}</Title>}
      {children && <div className="actions" style={{ justifyContent: "center" }}>{children}</div>}
    </div>
  );
}

export function Steps({ step, of = 3, title, text }: { step: number; of?: number; title: string; text: string }) {
  return (
    <div className="prompt">
      <div className="progress" aria-hidden="true">{Array.from({ length: of }, (_, i) => i + 1).map((i) => <span key={i} className={i <= step ? "done" : ""} />)}</div>
      <small>Step {step} of {of}</small>
      <h1>{title}</h1>
      <p>{text}</p>
    </div>
  );
}

export function SignInNotice({ inside = false }: { inside?: boolean }) {
  const { signIn, opening } = useSession();
  return (
    <Notice label="Your account" title="Sign in to continue" text="Use your email. You don’t need to add any money." icon={LogIn} inside={inside}>
      <button className="btn primary" onClick={signIn} disabled={opening}>{opening ? "Opening…" : "Continue with email"}</button>
    </Notice>
  );
}

export const Loading = () => <p role="status" className="row"><LoaderCircle aria-hidden="true" />Loading…</p>;

/** Loads data for the signed-in person, and loads it again when they change. */
export function useData<T>(path: string | null) {
  const { user } = useSession();
  const [state, setState] = useState<{ path: string | null; data?: T; error?: ApiError | Error }>({ path: null });
  const key = user === undefined ? null : path;
  const reload = useCallback(async () => {
    if (!key) return;
    try { const data = await api<T>(key); setState({ path: key, data }); }
    catch (error) { setState({ path: key, error: error as Error }); }
  }, [key]);
  const userId = user?.id;
  // Never show one person's data to the next person who signs in.
  useEffect(() => { setState({ path: null }); void reload(); }, [reload, userId]);
  return { data: state.path === key ? state.data : undefined, error: state.path === key ? state.error : undefined, reload };
}

export function Loader<T>({ state, children }: { state: { data?: T | undefined; error?: Error | undefined; reload: () => void }; children: (data: T) => ReactNode }) {
  const { user } = useSession();
  if (state.data !== undefined) return children(state.data);
  if (user === null && (!state.error || (state.error instanceof ApiError && state.error.status === 401))) return state.error ? <SignInNotice /> : <Loading />;
  if (!state.error) return <Loading />;
  const missing = state.error instanceof ApiError && state.error.status === 404;
  return (
    <Notice label={missing ? "Not available" : "Connection problem"} title={missing ? "We couldn't open this page." : "This didn't load."} text={messageOf(state.error)} icon={TriangleAlert}>
      {missing ? <Link className="btn" href="/">Go home</Link> : <button className="btn primary" onClick={state.reload}>Try again</button>}
    </Notice>
  );
}

/** Runs one action at a time and keeps its error message. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = useCallback(async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try { await work(); } catch (problem) { setError(messageOf(problem)); } finally { setBusy(false); }
  }, []);
  return { busy, error, run };
}

export const ErrorText = ({ children, id }: { children?: ReactNode; id?: string }) => (children ? <span className="error" role="alert" id={id}>{children}</span> : null);

export function TextField({ label, value, onChange, error, rows, hint, ...input }: {
  label: string; value: string; onChange: (value: string) => void; error?: string | undefined; rows?: number; hint?: string; maxLength?: number; placeholder?: string; type?: string;
}) {
  const id = `f-${label.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  const shared = { id, className: "field", value, "aria-invalid": Boolean(error), "aria-describedby": error ? `${id}-e` : undefined, ...input };
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      {rows ? <textarea rows={rows} {...shared} onChange={(e) => onChange(e.target.value)} /> : <input {...shared} onChange={(e) => onChange(e.target.value)} />}
      {hint && !error && <small>{hint}</small>}
      <ErrorText id={`${id}-e`}>{error}</ErrorText>
    </div>
  );
}
