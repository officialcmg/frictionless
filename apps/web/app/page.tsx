import { Account } from "../components/account.tsx";

export default function Home() {
  return (
    <div className="page">
      <header className="top">
        <span className="brand">
          <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
            <path d="M15 32A15 15 0 1 1 32 17" stroke="currentColor" strokeWidth="3.5" />
            <path d="M15 13L35 22L27 25L32 32L27 35L22 27L17 34Z" fill="currentColor" />
          </svg>
          frictionless
        </span>
        <span className="badge">Testnet</span>
        <Account />
      </header>
      <main className="hero">
        <h1>
          You built it.<br />Can they<br /><em>use it?</em>
        </h1>
        <p>Ask five people to try your product. See where they hesitate, what they expected, and what to fix.</p>
      </main>
    </div>
  );
}
