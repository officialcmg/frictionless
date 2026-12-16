# Shared peer evidence · 16–17 December 2026 EAT

Two separate Chrome profiles signed in by email through CKB Keyway React 0.2.21. Each signed a distinct local identity challenge. CCC 1.16.1 verified both signatures as `CkbSecp256k1` with compressed public keys (0x followed by 66 hex digits). A separate negative test rejected replay, a changed role, a foreign origin and tampering. The probe issues no application session. A valid signature alone grants no study permissions.

The live app accepted http://localhost:5173 (200) and rejected https://unregistered.invalid (403) at the auth cleanup endpoint. The owner added https://frictionless.chrismg.dev to the CKB Keyway allowlist. Both accounts completed live sign-in on that domain. The public app ID is in [live.tsx](../probes/live/live.tsx). Test accounts, email automation and browser state stay outside the repository.

## Live application session check · 17 December 2026

On `b614e76`, two isolated Chrome contexts used the deployed Sign in button at https://frictionless.chrismg.dev. Each started with a null user, verified its own email through CKB Keyway React 0.2.21 and signed the site's sign-in challenge. The test checked the origin, app ID, purpose and no-payment notice before signing. Both challenge and verification requests returned 200. No endpoint was mocked.

Both browsers held distinct user IDs simultaneously. Each matched its own /api/me after reload. Both `__Host-fl_session` cookies were Secure, HttpOnly, SameSite=Lax and scoped to /. Signing out the creator left the tester signed in. Each app logout returned 200 and each SDK logout returned 204. For both users, /api/me returned a null user after logout, including when the old cookie was supplied explicitly. No funding, channel or payment action was part of this test.

## Local application session check

On 17 December the two profiles signed fresh messages from the actual Fastify API. The test adapter passed the API challenge through the SDK and returned its nonce and signature to the API. It used a fresh PostgreSQL cluster via scripts/with-postgres.mjs and the same Playwright cookie jar per profile. Both profiles received distinct user IDs matching GET /me and HttpOnly session cookies. Repeating verification returned 401. After logout, GET /me returned a null user both with the current cookie jar and with the previous cookie explicitly replayed. The deployed Vercel rewrite was outside this check.

Run `node scripts/with-postgres.mjs node --test apps/api/test/auth.test.ts` with TEST_DATABASE_URL unset for the isolated regression suite. All ten cases passed, including tampering, wrong origin and expired sessions. This suite uses generated signers. The live SDK run was separate.

## Observations

| Check | Result |
| --- | --- |
| Fresh creator and tester | Two distinct hosted Fiber node IDs, each with 0 CKB and zero channels |
| Local baseline | Three native FNN 0.10.1 processes connected on loopback, zero pending channels |
| Hosted peer | Both SDK sessions connected and independently found the exact Railway node key in listPeers |
| Restart | Same Railway peer key after restart, both restored sessions verified the peer again |
| Exposure | Live container TCP listeners 127.0.0.1:8227 and 0.0.0.0:8228. One Railway TCP proxy to 8228, no HTTP domains |
| Connectivity baseline | No funding or payments during the initial connection check. See Phase 1 below. |

A peer connection lets nodes communicate. A payment needs funded channels. With zero channels neither account has usable capacity. For a 300 CKB attempt and 100 CKB follow-up, the peer needs at least 400 CKB available to send towards the tester after reserves. The creator also needs enough to send the rewards and routing fees. Confirm both directions and the actual route before accepting work. A deposit in a tester’s wallet does not establish that capacity.

## Phase 1 · Zero-balance tester

17 December 2026 EAT, FNN 0.10.1. One faucet claim funded the verified Railway testnet peer with 10,000 CKB. The tester had 0 CKB, zero channels and an advertised automatic contribution of 100 CKB. No creator or tester wallet received funds.

At 00:34:42.224 the peer proposed 1,000 CKB for one private, bidirectional channel at 1,000 shannons/kB. The SDK briefly reported a pending channel with 900 CKB receivable. At 00:34:53.286 the peer reported `Closed / FUNDING_ABORTED`, 11.06 seconds after submission. Its failure detail recorded a `TxAbort` from the tester during `CollaboratingFundingTx` with the message “Funding failed”. This does not establish the precise cause or minimum tester balance.

The final check found zero open or pending channels, no funding outpoint, 10,000 CKB still spendable by the peer and 0 CKB in the tester wallet. Actual locked contribution, opening fee paid and usable inbound capacity were each zero. No route fee was measured. No retry, close, invoice or payment occurred. The approval is exhausted. Exclude pending balances from admission and capacity reservations.

## Reverse direction · local negotiation only

17 Dec 2026 · Three disposable FNN 0.10.1 nodes, empty keys, loopback listeners, no bootnodes and auto-accept disabled. No live account, Railway mutation, signing or broadcast. The external-funding call rejected 9,999,999,999 shannons and began negotiation at 10,000,000,000. This boundary applies to the tested channel features and plain secp256k1 lock. Fiber computes the reserve from the negotiated lock size and shutdown script ([source](https://github.com/nervosnetwork/fiber/blob/v0.10.1/crates/fiber-lib/src/fiber/channel.rs#L6627-L6699)).

The accepting peer queried `list_channels` with `only_pending: true` and the tester node key. The other node's filter returned no request. The matching row had `is_acceptor: true`, `NegotiatingFunding`, empty flags, no outpoint, native CKB and zero remote balance after reserve. The private RPC accepted that row's temporary `channel_id` via `accept_channel` for 600 CKB and returned a distinct final ID. Provisional peer balance was 500 CKB. The external request timed out on the unfunded fixture. No usable capacity or live fee was measured.

The [pending RPC representation](https://github.com/nervosnetwork/fiber/blob/v0.10.1/crates/fiber-lib/src/rpc/channel.rs#L110-L139) synthesizes some fields. Do not use its public or one-way flags as proof of terms. The [hosted SDK](https://github.com/officialcmg/ckb-keyway/blob/e204678eb8385a8099d48e77c2043301f97d8c09/src/sdk/browser/create-managed-keyway.ts#L144-L222) waits for collaboration before returning the unsigned funding transaction. The peer must observe the temporary ID itself. Before an approved trial, bind the verified tester to its node, exclude pre-existing IDs and accept only one unambiguous fresh request within the authorized window. Reject stale, duplicate or mismatched requests. No automatic acceptance service is deployed.

For one plain input with ordinary change, budget 100 CKB funding, a separate [62 CKB reserve](https://github.com/officialcmg/ckb-keyway/blob/e204678eb8385a8099d48e77c2043301f97d8c09/src/sdk/browser/fee-reserve.ts#L145-L166), 61 CKB change and both fees. An offline CCC 1.16.1 transaction fixture assumed 1,000 shannons funding fee and 1,000 shannons/kB for the reserve send. 223 CKB failed to form change. 224 and 225 worked with a simulated 464-shannon reserve fee. These are illustrative amounts, not live quotes. Exact fee-matched no-change inputs can differ. A proposed 225 CKB test grant is below the [236 CKB send-limit offer threshold](https://github.com/officialcmg/ckb-keyway/blob/e204678eb8385a8099d48e77c2043301f97d8c09/src/sdk/browser/send-limits.ts#L24-L30). Check the actual preview and reserve outcome separately. Reserve failure can follow a successful open.

## Tester-initiated attempt · live testnet

17 December 2026 EAT. The grant wallet sent exactly 225 test CKB in a single plain cell to the same verified tester. The transaction committed and cost 464 shannons (0.00000464 CKB). No faucet claim, creator funding or top-up occurred.

The existing hosted session restored. The SDK asked “Sign this message?” for the local identity proof. The peer was already connected. The probe then asked to open a 100 test CKB channel. The SDK never reached the funding approval, daily limit, code or fee reserve dialogs.

- 00:57:36.326 · The tester started one private channel with 100 CKB requested.
- 00:57:38.853 · The peer matched one new request and accepted with 600 CKB proposed.
- After 18.28 seconds the managed node returned HTTP 400, `Request timeout`. The SDK reported `unknown`, 500 CKB provisional receive and 0 send. No ready capacity or time to ready was measured.
- At 00:58:25 the peer still reported `SigningCommitment`. Both original cells remained live, including the transaction pool check. The tester held 225 CKB and the peer 10,000 CKB. No channel contribution, opening fee or separate 62 CKB reserve had settled.

- At 01:03:26 EAT the peer reported zero open and pending channels. Its failed-opening record for the reverse direction was `Closed / FUNDING_ABORTED`, with no funding outpoint. The peer explicitly reported that external funding submission timed out in `SigningCommitment`. No manual closure occurred.

The attempt exhausted its approval. Do not retry, top up, close or infer readiness from provisional balances. No payment, invoice or change to CKB Keyway occurred.

The pinned [managed RPC client](https://github.com/officialcmg/ckb-keyway/blob/e204678eb8385a8099d48e77c2043301f97d8c09/src/server/managed-node.ts#L236-L247) sets a 15-second request timeout. The installed Fiber SDK reports an aborted fetch as `Request timeout`. This fits the observed error, but does not establish what delayed the unsigned transaction. The [Fiber external funding timeout](https://github.com/nervosnetwork/fiber/blob/v0.10.1/crates/fiber-lib/src/fiber/config.rs#L94-L97) defaults to five minutes. A client timeout alone does not establish the channel's terminal state.

## Local timeout reproduction

17 Dec 2026 · Disposable FNN 0.10.1 nodes used loopback connections, synthetic 225 and 10,000 CKB cells and the actual Fiber SDK 0.2.8. The opener requested 100 CKB. The chain fixture served simulated funding inputs and read-only metadata. No signed funding submission, broadcast or live channel request occurred. The earlier empty-wallet test proved only acceptance. These runs also exercised the return of the unsigned transaction.

| Conditions | SDK deadline | Observed response |
| --- | ---: | --- |
| Cached reads, private or public, peer proposing 100 or 600 CKB | 15 s | All four returned unsigned in 121–124 ms |
| Private, 600 CKB, seven peer-side reads delayed 1.4 s each and input lookup delayed 6 s | 15 s | Request timeout at 15.005 s, peer reached SigningCommitment |
| Same peer delays | 60 s | Two-input unsigned transaction for 700 CKB at 15.959 s |
| One 16 s input lookup | 60 s | Fiber retried the slow lookup internally. No unsigned result within the observation window |

Fiber [waits for the peer commitment](https://github.com/nervosnetwork/fiber/blob/v0.10.1/crates/fiber-lib/src/fiber/channel.rs#L1419-L1496) before [returning the negotiated transaction](https://github.com/nervosnetwork/fiber/blob/v0.10.1/crates/fiber-lib/src/fiber/network.rs#L2519-L2536). The managed host allows up to 120 seconds but observes caller cancellation. The 15-second client deadline explains the reproduced failure. A later read-only sample of eight public RPC calls from Railway took 4.012 seconds. It cannot identify the slow call in the original live attempt.

Proposed change for the CKB Keyway owner only: give `open_channel_with_external_funding` a 60-second RPC deadline, retain 15 seconds for other calls, preserve authentication and error handling, and reconcile any timeout before another opening. No CKB Keyway changes were made.

## Reproduce the connection check

Use the disposable dependency setup in [KEYWAY.md](KEYWAY.md) and copy the contents of `probes/live/` into the lab. Run `node serve.mjs` there and `node verify.mjs` in another terminal. The server binds loopback only. For the independent native baseline, run `python3 /absolute/path/to/probes/live/peers.py` from the extracted official FNN 0.10.1 release directory containing fnn and config/testnet/config.yml.

Use isolated test profiles on /#creator and /#tester. Verify the identity-only message, start hosted Fiber and read balances. Under Operator setup review only the connection to the address below. Verify the dialog address before confirming Connect. Use Check peer connection to compare the peer key. Stop there.

- Peer address `/dns4/thomas.proxy.rlwy.net/tcp/31563`
- Peer key `0x022f73127b6f18d32c526c01b34f420dc37bf26e7d1014a88c5158ca2fb09a7906`
- Testnet chain `0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606`

## Operations

Railway project Frictionless, service fiber-peer, one replica, sleep disabled, restart policy ALWAYS. Set dockerfilePath to Dockerfile in the service settings. A rebuild using Railpack detection failed even with the file present. The Railway environment is named production. The pinned FNN template uses CKB testnet exclusively. Keep /data and FIBER_SECRET_KEY_PASSWORD together across deployments. Never replace either to fix a startup issue. Keep auto-accept disabled. Verify the original public key and loopback RPC after changes.

Initial deploy used `railway up . --path-as-root -s fiber-peer --detach` from [infra/peer](../infra/peer) linked to this project. Do not upload the repository root. For GitHub deployments use officialcmg/frictionless branch main, root /infra/peer and watch /infra/peer/** once those files exist on main. Do not run both a webhook and a separate deploy action.

See the [testnet funding record](../infra/TESTNET-FUNDS.md) for the grant wallet scope. Node funding does not authorize another channel attempt, reward payments, closures or mainnet use. Never treat the probe’s sample numbers as authorization.
