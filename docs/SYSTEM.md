# Frictionless system design · testnet pilot

Decision record · 16 December 2026 · [Implementation checklist](../PLAN.md) · [Approved UI](design/README.md) · [SDK checks](KEYWAY.md)

**Use one shared routing peer for the pilot if the live acceptance test passes. Give every study its own budget and obligations in PostgreSQL.** A user can hold both roles. No channel is opened on login. Prefer existing routes and provision missing receiving capacity only for eligible participants. No real-value custody or escrow is proposed.

## Components

```mermaid
flowchart TB
  B["Browser · Next.js + CKB Keyway React"] --> V["Vercel · web and /api rewrite"]
  V --> A["Railway · TypeScript API"]
  B --> K["CKB Keyway · email, signer and hosted user nodes"]
  A --> DB[("Railway PostgreSQL")]
  W["Railway · background worker"] --> DB
  W --> G["Restricted peer adapter"]
  G --> H["One persistent Fiber routing peer"]
  K <-->|"Fiber peer connections"| H
  H --> C["CKB testnet RPC"]
  K --> C
```

| Boundary | Responsibility |
|---|---|
| Vercel · apps/web | Next.js and React. Public pages, study editor, attempts and reports. Load wallet SDK on the client. Use a stable registered origin. Proxy /api/* to Railway using [external rewrites](https://vercel.com/docs/routing/rewrites). |
| Railway · apps/api | Stateless TypeScript HTTP API, proposed Fastify. Own sessions, permissions, eligibility, budget enforcement, invitations, evidence metadata and receipts. Use secure host-only cookies, CSRF and origin checks. Test direct access to the Railway endpoint. A rewrite is not authentication. Return private, no-store for personalized data. |
| Railway · PostgreSQL | Source of truth for application state and durable jobs. One transaction writes a state transition and its outbox job. Start with row locking and SKIP LOCKED, leases and idempotent retry. No Redis dependency. |
| Reference images · PostgreSQL | Changed 17 December 2026: redacted reference images are stored in the private database instead of a separate bucket. The API accepts PNG, JPEG or WebP up to 4 MB, decodes and re-encodes each one to WebP without metadata, and streams it only to the study owner and people holding a place. This keeps permission checks in one place for the pilot. Move to a private bucket if image volume grows. |
| Railway · apps/worker | Poll queued setup tasks and authorized node observations, expire unused holds and flag ambiguous payments. Start as a separate process from the same backend code. Never hold the user’s SDK token, OTP or signing key. Never initiate a replacement payout on timeout. |
| Fiber service | One identity, one writer, persistent state, separate testnet funds and restricted RPC. Keep the browser and public API away from raw node management. The peer forwards payments and contributes its own channel funds. It does not receive study budgets as deposits. |

Use [Railway private networking](https://docs.railway.com/networking/private-networking) for internal traffic. Expose only the peer listener via [TCP proxy](https://docs.railway.com/networking/tcp-proxy) and announce the external domain and assigned port. Keep administrative RPC on loopback behind an authenticated, narrowly scoped adapter. Disable sleep and automatic scaling for the peer. [Volumes cannot use replicas](https://docs.railway.com/volumes/reference). Test restart, reconnection, unique identity, monitoring and safe recovery with disposable channels. Never start two writers or restore stale live channel state. If hosted CKB Keyway cannot dial the advertised endpoint, move only the peer to a persistent VM with stable public TCP. Confirm WSS separately for browser nodes. No services have been provisioned.

## What happens at join

| Event | Action | Financial consequence |
|---|---|---|
| Verified signup | Bind signed wallet identity to a server session. Queue one capped testnet grant of 225 CKB, sent quietly by our own service. | No channel, study reward or right to receive funds yet. |
| Publish | Version the task, reward terms, budget and audience. Check available sender capacity against outstanding obligations. | No transfer. The cap cannot stop the creator spending elsewhere. |
| Join | Verify access, consent, eligibility and slots. Temporarily hold one place. Read actual channel status and usable capacity. | No reward yet. Avoid committing funds for anonymous visitors. |
| Ready | Atomically allocate the slot, sender budget and tester capacity. Enter the task only when checks pass. | Local reservation only. External payments can change capacity. |
| Submit | Store the immutable prediction, pin, outcome and explanation exactly once. The tester's wallet, already open, makes the payment request for later. | A documented attempt is reviewable even when the user stopped. No automatic transfer. |
| Review | Approve qualifying evidence or ask for a specific missing item. Escalate disputes. | An approved reward remains owed until reconciled. No silent expiry. |
| Pay | The prepared invoice becomes the reward's invoice on acceptance. The creator checks the amount and fee, approves in the browser and pays that invoice. | One routed payment per reward. Separate optional follow-up invoice. |
| Finish | Our payment node confirms payments it passed on, or the tester's wallet does. Neither side can undo the other's report. | Keep channels for reuse. |

A slot hold expires after a proposed 10 minutes of inactivity before work begins. Keep preflight failures resumable. Keep the setup job separate from the slot so a late chain confirmation cannot create an extra place or duplicate channel. Never expire submitted work. The presenter may show a testnet-only prepared panel if fresh setup fails, with that limitation disclosed.

## Channel policy

1. Identify the authenticated tester’s node and verify its ownership before allocating peer funds. Check existing ready native CKB channels first. One reusable channel per participating account is a target, not a requirement. A route through other peers is acceptable when verified. Do not blindly add channel balances to claim a single route exists.
2. Calculate maximum individual exposure. For a 300 attempt and one possible 100 follow-up, allow 400 usable inbound per tester. If follow-ups are disabled, allow 300. Separately cap follow-ups across the study. Five testers require 1,500 base and at most 200 extra, yet conservatively reserving 400 on every tester edge requires 2,000 of usable peer-side capacity. This is separate from the creator’s budget. Capacity cannot be shared freely across edges. If allocating the extra 100 later, check it before offering additional work.
3. For a new tester with no usable route, verify a funding source and obtain approval before channel opening. The [SDK accepts an explicit peer](https://github.com/officialcmg/ckb-keyway/blob/e204678eb8385a8099d48e77c2043301f97d8c09/src/sdk/browser/create-keyway.ts#L595-L615). Prove connectivity first. The peer operator, not the user SDK, must correlate an authorized pending request with the requesting node and temporary channel ID. Test manual [accept_channel](https://github.com/nervosnetwork/fiber/blob/v0.10.1/crates/fiber-lib/src/rpc/README.md#channel-accept_channel) with its own funding_amount. Disable unconditional funded auto-accept. Fail closed if the pending ID and ownership cannot be reliably matched. Cap simultaneous openings and total locked funds. Reject arbitrary peer requests.
4. Measure peer contribution minus actual reserves and constraints after CHANNEL_READY. A 400 contribution is not necessarily 400 spendable. Verify the receiver’s canReceive, sender’s canSend and estimate the actual route. No user deposit requirement. A testnet wallet grant can cover local setup but cannot supply the opposite side of a channel.
5. An existing channel with too little inbound fails this check. The reviewed [v0.10.1 channel API](https://github.com/nervosnetwork/fiber/blob/v0.10.1/crates/fiber-lib/src/rpc/README.md#channel-update_channel) does not expose an in-place funding increase. [Rebalancing](https://github.com/nervosnetwork/fiber/blob/v0.10.1/docs/channel-rebalancing.md) requires a circular route and moves existing liquidity. A tester connected by a single channel cannot rely on this. Prefer another proven route, a prepared participant, or an explicitly approved additional channel after measuring cost. Do not silently close and reopen. Recheck before every send.
6. Do not promise availability based on the database. A participant may use the same channel elsewhere. Reconcile settled amounts against fresh balance snapshots before consuming or releasing holds. Stop admissions on stale or contradictory evidence. Never ask a tester to repeat completed work to fix a payment problem.

## Routed settlement

```mermaid
sequenceDiagram
  participant T as Tester
  participant A as Railway API
  participant C as Creator
  participant H as Fiber peer
  T->>A: Submit attempt and bind invoice
  C->>A: Approve evidence and claim payment once
  A-->>C: Immutable invoice, amount and fee ceiling
  C->>C: Verify, estimate, confirm and dispatch via SDK
  C->>H: Conditional transfer of reward plus routing fee
  H->>T: Forward reward against the same payment hash
  T-->>H: Fulfill
  H-->>C: Fulfill
  C-->>A: Sender observation
  T-->>A: Receiver observation
```

This illustrates a two-hop route. The network may choose another path. The creator pays the tester’s invoice once. Never collect a first invoice to the platform and issue an unrelated second payment. A study-specific node would add identities, persistent state and more channels while offering no automatic liquidity advantage. Use study IDs and database authorization for separation.

**Fee check.** The [tagged RPC guide](https://github.com/nervosnetwork/fiber/blob/v0.10.1/crates/fiber-lib/src/rpc/README.md#channel-accept_channel) documents a default proportional forwarding rate of 1,000 ppm. At that rate a single forwarding peer costs about 0.3 CKB on 300 and 0.1 on 100. Five attempts and two follow-ups would cost 1.7 in fees, exceeding the mockup’s 1 CKB allowance. The illustrative 0.001 per-send cap would also fail. Measure estimates, show the real ceiling and block publication or request a revised budget. Never silently raise a cap. A testnet zero-fee peer must be configured and verified before assuming zero.

## Data and API contracts

Use UUIDs, integer shannons serialized as decimal strings, UTC times, opaque invite tokens stored hashed and versioned schemas shared by API and web. A client cannot set account, node ownership, amount, approval or settlement status by assertion.

| API | Durable data and invariants |
|---|---|
| POST /auth/challenge, /auth/verify, /auth/logout | users, verified wallet bindings, one-use nonces and revocable sessions. See KEYWAY.md. |
| POST /studies, /studies/:id/publish | studies, study_versions, invites and budgets. Public catalog excludes unlisted records. Freeze terms at publish. |
| POST /studies/:id/claims, GET /claims/:id | claims, node_bindings, channel_snapshots, capacity_holds, setup_jobs. Unique tester/version and one pending setup per node and peer. Check prior idempotency result before retry. |
| PUT /claims/:id/prediction, POST /claims/:id/attempt | prediction write-once, attempt unique by claim, image-relative coordinates, private evidence. Authorize the claimant. |
| POST /attempts/:id/review, /attempts/:id/follow-ups | Owner only. Audit decisions, enforce follow-up count and reserve each extra reward separately. |
| POST /rewards/:id/invoices, /rewards/:id/dispatch | One reward per work item. Unique network/hash, one live invoice per reward. Bind to tester, currency, amount, expiry and payee. Compare the hash again at approval. |
| POST /rewards/:id/observations, GET /me/earnings | Append observations by source. Pending, reported, confirmed by recipient and independently verified are distinct. A forwarding record alone does not prove the final recipient. |
| GET /reports/:token | Separate revocable, aggregate-only projection. No raw embeds, account fields or payment details. |

Serialize admission by locking study budget, participant and channel rows in a consistent order. Check remaining slots and funds, insert unique claim and holds, then commit together. No network calls inside the transaction. A durable worker retries setup jobs, never financial dispatch. Persist the payment hash before dispatch. On timeout reconcile the original hash and block replacement until definitive failure. If no trusted provider API is available, rely on explicitly attributed confirmations for the pilot and leave independent verification open.

## First proof before deployment

Run `python3 probes/reservations.py` with PostgreSQL binaries on PATH. It uses integer CKB for small examples in a disposable local database. The implementation must use shannons. This proves concurrent admission logic only. Next run G1–G5 with separate authorized profiles. Verify the custom peer accepts a funded channel, a 300 payment followed by 100 settles without reopening, a repeat attempt with insufficient inbound is blocked, and an interrupted send never duplicates. Record redacted evidence and the route fee. If the peer fails, test prepared accounts on existing routes before considering any alternative payment model.

