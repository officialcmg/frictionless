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

The attempt exhausted its approval. Do not retry, top up, close or infer readiness from provisional balances. No payment or invoice was made.

## Second tester-initiated attempt · 17 December 2026

The same tester held 225 test CKB and the peer held 10,000. No channel was open or pending. The peer's pending query included two historical rows marked Closed / FUNDING_ABORTED with no outpoint.

The restored session showed “Sign this message?”, “Connect to this peer?”, the probe's 100 CKB confirmation, then “Activate Fiber payments?”. The tester confirmed the private request at 02:53:11.777 EAT. The peer matched it and accepted with 600 CKB at 02:53:14.403. The funding preview showed 99.99999754 CKB, a 62 CKB reserve and a quoted network fee of 0.00000710 CKB. The funding amount differed from the approved 100 CKB by 246 shannons, so the tester stopped before signing.

The negotiation reached SigningCommitment. The peer's provisional 500 CKB local and 0 CKB remote did not become usable. At 02:58:28.676 EAT the peer showed Closed / FUNDING_ABORTED with no outpoint and no remaining open or pending channel. Both original cells were still live including the pool check. Contributions, fees and reserve transfers were zero. No time to ready or usable channel capacity was measured. No closure, invoice, payment or retry was requested.

## Verified private channel · 17 December 2026

The same tester started with 225 test CKB and the peer with 10,000. Neither had an active or pending channel. The session and peer connection were already available. Prompts appeared in this order.

1. “Sign this message?” for local identity verification.
2. Probe confirmation for a 100 CKB private channel to the verified peer at 03:07:22.561 EAT.
3. “Activate Fiber payments?” for 99.99999754 CKB displayed funding, 62 CKB reserve and 0.00000710 CKB network fee. The display difference was within the approved 0.001 CKB tolerance. No code or daily limit prompt appeared.

The peer accepted with 600 CKB at 03:07:26.471 and reported ChannelReady at 03:08:35.674, 73.113 seconds after confirmation. The SDK reported ready 77.544 seconds after the initial click. The tester showed one ready channel, 500 CKB receivable and 0 sendable. The peer confirmed 500 local and 0 remote.

On-chain reconciliation showed a 700 CKB channel output, 100 from the tester and 600 from the peer. The tester paid 464 shannons of the 710-shannon opening fee and the peer paid 246. The displayed amount plus the full fee equals the tester’s actual debit of 100.00000464 CKB. A separate 62 CKB reserve transfer cost 9,280 shannons. Final on-chain balances were 62.99990256 for the tester and 9,399.99999754 for the peer.

The channel remains open. Capacity covers the 300 plus 100 example in principle. No invoice, route, reward payment or closure was tested.

## Creator channel · 17 December 2026

The creator received one 1,000 test CKB grant. Identity and peer connection checks preceded the private channel confirmation at 03:20:07.118 EAT. The peer verified the request and accepted at 03:20:11.587. The activation dialog showed 599.99999754 CKB channel funding, 62 CKB reserve and 0.00000710 CKB network fee. The 700 CKB output committed with 600 from the creator and 100 from the peer. The creator paid 464 shannons and the peer paid 246.

The next email prompt failed the automation’s purpose or recipient check. No code was entered for that prompt. Two chain reads showed no separate reserve transaction. The creator retains 399.99999536 CKB on chain. The creator node has no 62 CKB reserve. Use cooperative closure only if separately approved. Never force-close this channel.

The peer reported ChannelReady at 03:21:50.914, 103.796 seconds after confirmation. A fresh wallet read showed 500 sendable and 0 receivable. Both private channels were ready at the peer, with 500 receivable on the tester side. These balances alone do not prove a payment route.

## First live reward · 17 December 2026

Two isolated production browser profiles verified payment access. The creator published an unlisted, single-participant study with 300 test CKB per attempt and one optional 100 CKB follow-up. The 401 CKB budget check passed against 500 sendable. The tester passed the 500 CKB receive check, submitted, and created an invoice after acceptance.

The creator selected Pay 300 once. The app showed “No Fiber route is currently available for this payment.” The tester remained at “Ready to be paid”. There was no quote, confirmation dialog, dispatch request, debit or fee. That run ended before dispatch.

Both channels stayed private, enabled and ready with zero pending transfers. Creator send/receive stayed 500/0 and tester 0/500. The peer reported 1,000 ppm on both channels, equivalent to 0.3 CKB on 300 at that rate. This is not a measured payment fee. The next test used the same channels.

## Settled reward · 17 December 2026

On production build 807cbdc, two isolated profiles reloaded with caching disabled. The tester replaced the request for the same accepted attempt. The creator confirmed 300 test CKB once with an estimated and maximum fee of 0.3 CKB. A reload during dispatch showed “Checking payment…” with no second Pay button. The tester clicked “Check my balance”. The receipt report returned HTTP 200 about 4.32 seconds after confirmation began, including page reload and wallet checks. The creator showed Paid and the tester showed Received.

| Endpoint | Send before | Receive before | Send after | Receive after |
| --- | ---: | ---: | ---: | ---: |
| Creator | 500 | 0 | 199.7 | 300.3 |
| Tester | 0 | 500 | 300 | 200 |

All amounts are test CKB. One send request returned HTTP 200. Activity showed one paid attempt. The creator debit of 300.3 less the tester credit of 300 gives an actual fee of 0.3. Both channel balances reconciled at the peer with zero pending transfers. The on-chain wallet balances were unchanged. Both channels stayed open.

## Paid follow-up · 17 December 2026

The creator asked one optional question on the same accepted attempt. The tester replied and created a separate invoice after acceptance. The confirmation showed 100 test CKB, an estimated and maximum fee of 0.1, and a maximum total of 100.1. One send request returned HTTP 200. After reload the creator saw Sent, then Paid after the tester checked their balance. The tester saw Received. Receipt confirmation took 6.034 seconds from the confirm action, including reload and wallet checks. There was no second Pay button.

| Endpoint | Send before | Receive before | Send after | Receive after |
| --- | ---: | ---: | ---: | ---: |
| Creator | 199.7 | 300.3 | 99.6 | 400.4 |
| Tester | 300 | 200 | 400 | 100 |

Both original channels remained ready with no pending transfers. The 100.1 debit and 100 credit establish a 0.1 test CKB fee. The two rewards together cost 400.4 against the 401 cap. No additional channel or on-chain funding was needed. On-chain balances were unchanged.

Reporting issue on build 807cbdc: the creator’s Study spending and Recent activity still showed 300 paid after reload. The response showed both rewards paid and the tester’s activity showed both credits. The spending query counts only base attempts.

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

## Single tester pilot · 17 December 2026

The grant service started locked on its own volume. The peer had two ready channels, no pending openings and no pending transfers. Railway recorded a backup before maintenance and another with the old deployment stopped at 02:24:09 UTC. The offline snapshot referenced 813 MB. After one restart, the stock Fiber 0.10.1 executable checksum, peer identity, funding lock, proxy, volume, channel IDs, funding outpoints and balances matched the baseline. Both channels were ready with no pending transfers. The pilot locks allow one specified grant and one specified tester node. Researcher acceptance remained disabled.

The new account used a separate browser profile. Before allowlisting, both payments and setup were off. Once enabled, the same account signed out and signed back in using the ordinary email and signature flow. No wallet funding action was required. These are pilot timings, including operator checks where noted.

| Step | Observation |
| --- | --- |
| Creator opens a fresh draft | 5.747 s including loading My studies |
| Enter brief, upload reference, save unlisted terms and capture budget | 3.596 s · [Budget](evidence/setup-pilot/01-budget.png) |
| Creator balance | [99.6 sendable](evidence/setup-pilot/02-check.png) for a 401 test CKB maximum. A repeat balance check after reloading the same draft took 2.369 s. |
| Review and publish | [Funding required](evidence/setup-pilot/03-funding-required.png) within 2.870 s, including capture and opening the tester account page. A repeat click with the known balance showed the block in 35 ms. No publish request reached the server. |
| Tester logout | HTTP 200 in 0.634 s from the start of the logout check |
| Repeat sign-in | About 14 s including browser startup, inbox delivery and wallet signature |
| Grant queued | 02:29:55.632 UTC, with no node or channel |
| Signed transaction saved | 02:30:26.896 UTC, 31.264 s after queueing, including the manual pilot identity check and unlock |
| Grant confirmed | 02:30:40.626 UTC, 13.730 s after signing and 44.994 s after queueing |
| Wallet check | [225 test CKB on-chain](evidence/setup-pilot/04-wallet.png), zero spendable in Fiber and no earnings activity. Setup reported open. |

An independent testnet read verified a committed single-input transaction, exactly 225 CKB to the address derived from the verified tester identity, a 464 shannon fee and 98,549.99998608 CKB change back to the grant wallet. The worker did not require a node ID. The grant is separate from study compensation.

The creator requested one participant, 300 per attempt and one 100 follow-up, plus a 1 CKB routing allowance. The previous two rewards had left the creator 301.4 CKB short. The first publish attempt left the draft unpublished.

### Automatic start and submission

On 17 December 2026 the creator revised the same unlisted draft to one 70 test CKB attempt and one optional 20 test CKB follow-up. The 91 CKB maximum included a 1 CKB routing allowance. No top-up was needed. This was scripted product testing with an isolated account and synthetic feedback. Do not count it as independent user research.

| Step | Timing and result |
| --- | --- |
| Revise, publish and open | 9.540 s including [study review](evidence/setup-pilot/05-review.png) and [invitation](evidence/setup-pilot/06-invite.png) captures |
| Confirm eligibility, consent and start | 3.187 s to the [receive setup](evidence/setup-pilot/07-setup.png) response |
| Setup to activation click | 49.245 s including a manual pilot-only check against the verified setup and node. The [single wallet approval](evidence/setup-pilot/08-approval.png) showed 99.99999754 funding, a 62 reserve and a 0.00000710 network fee on CKB testnet. The screenshot masks the values. |
| Activation to opened acknowledgement | 46.069 s. The tester did not press Start again. |
| Opened to place claimed | 1.869 s. The [prediction page](evidence/setup-pilot/09-started.png) appeared automatically. The claim succeeded 47.938 s after activation. |
| Prediction and feedback | 1.530 s from entering the scripted prediction through the [response](evidence/setup-pilot/10-response.png) to server acknowledgement. The app prepared a request 3.088 s later. [Submission](evidence/setup-pilot/11-sent.png) did not send funds. |
| Creator review | 4.601 s to open Responses and [review the attempt](evidence/setup-pilot/12-review.png). The server returned in_review with no reward ID. After an initial duplicate-action warning, a fresh server check confirmed that the attempt was still pending. |
| Creator acceptance | One acceptance returned HTTP 200. [Pay 70 test CKB](evidence/setup-pilot/13-accepted.png) appeared 1.098 s after the click. No further tester interaction was needed. The creator stopped without paying. |
| Hard reload of both profiles | The creator still saw Pay 70 test CKB and the API reported ready. The tester saw that no further action was required. The browser trace recorded one acceptance and zero sends. |

The test opened within 103.398 s of starting the timer immediately before ticking both consent boxes. This is an upper bound including the manual pilot unlock and screenshot capture. The place was claimed at 100.370 s. The only setup prompt after Start test was “Activate Fiber payments?” with the Activate button. At login, the tester had entered an email, entered the emailed code and approved “Sign this message?” for sign-in. No extra emailed code or daily-limit prompt appeared during Start test. The grant was already confirmed, so this run did not exercise the waiting screen. The tester saw “Feedback sent.” with “You’re all done” underneath. A payment request prepared automatically is not a payout.

The biggest delay was the wait around wallet activation. The pilot operator check accounts for some of it. The study screenshot also depicts a sample 1,000 CKB action, distinct from the actual 100 CKB channel approval. For a demonstration, label that image as sample study content so the two amounts are easy to distinguish.

Read-only checks found three channels and no pending openings. The pilot channel was ready with 500 CKB inbound, zero outbound and zero pending transfers. The funding transaction created a 700 CKB output. Its 710 shannon fee split into 464 for the tester and 246 for the peer. A separate 62 CKB reserve transaction cost 9,280 shannons. The tester retained 62.99990256 CKB on-chain. The peer retained 8,699.99999262 CKB. No payment route was exercised for this account.

### Local recovery checks

17 December 2026. The local grant, peer and stock-node suites passed 34 checks. The local API and disposable PostgreSQL suite passed 17, including the adapter contract. Explicit refusals stop consuming slots only once absent from both channel lists. Ambiguous accepts remain held. ShuttingDown does not count as an opening. The peer records and retries funded and closed notifications in order. Rejected grants reuse saved bytes with a live input. A spent input quarantines the grant and releases the worker for another lease. These changes were tested locally after the pilot and were not deployed.

### Peer confirmation readiness

On 17 December 2026 a read-only lookup on the running testnet peer returned exactly `Success` and the matching payment hash for both earlier settled rewards (300 and 100 test CKB). No identifiers or preimages are recorded here. These lookups concerned the earlier paid study only.

The local peer image includes a separate two-second poller behind `CONFIRM_PAYMENTS=true`. It reads up to 20 dispatched hashes from the authenticated pending route. Only a matching hash with status `Success` can trigger a settlement notice. An unavailable RPC or lost notice leaves the API in charge of the next poll. It never initiates a payment.

38 local infrastructure checks and 34 local API and PostgreSQL checks passed with zero skips. They covered failed, unknown and in-flight results, wrong hashes, duplicate entries, lost replies, overlapping ticks, unavailable API, a working acceptor during the outage, and idempotent settlement. The Linux peer image built locally. No additional restart or deployment took place. Automatic receipt confirmation remains unverified end to end on the live service.

Final read-only check on 17 December 2026 confirmed that both services were running with their single-pilot locks, identity files and journals in place. Researcher channel acceptance and automatic peer confirmation were off. The final infrastructure rerun passed 38 of 38 checks.

## Offline tester settlement · 17 December 2026

The API still limited payments to three test accounts during this check. The grant worker stopped before the [single peer transfer](../infra/TESTNET-FUNDS.md). With three ready channels, no pending openings and no outstanding transfers, the old peer writer stopped. Railway recorded an offline volume backup of 832 MB before the one replacement started from `3bac63c`.

The replacement matched the previous stock Fiber 0.10.1 binary checksum, identity, testnet chain, funding lock, storage volume, TCP endpoint and all three channel IDs, funding outpoints and balances. All three returned ready. Native auto-accept stayed at zero. Both application approval modes and peer confirmation were enabled. Both services dropped their single-pilot flags. The grant worker resumed from the same volume with one completed journal entry and no outstanding grants.

The pilot tester’s browser remained closed. The hosted wallet node remained online. The creator confirmed the accepted attempt once in the live app. The browser made one send request and displayed **Paid** 1.842 seconds after the confirmation action began. The invoice was settled with successful provider and sender observations. No tester action or manual status check was needed.

| Account | Can send before → after (test CKB) | Can receive before → after (test CKB) |
| --- | ---: | ---: |
| Creator | 99.60 → 29.53 | 400.40 → 470.47 |
| Pilot tester | 0 → 70 | 500 → 430 |
| Original tester | 400 → 400 | 100 → 100 |

The peer’s channel balances showed a 70.07 debit and a 70 credit. The difference matched the quoted 0.07 routing fee. All three channels remained ready with no pending transfers. The 20 test CKB follow-up was untouched.

After settlement, the running production API reported `PAYMENTS=on` and the public health endpoint returned `{"ok":true}`. No additional account or payment was used to check public access.

## First team phone test · 17 December 2026

A team member submitted the first response to “Would you know where to start?” from a phone. This was an internal test of the public study and payment flow. Exclude it from external research and traction counts. The creator used desktop Chrome at 1440 × 1024. This run did not independently assess the phone keyboard.

After a hard reload, the creator accepted the response once. The prepared invoice matched the attempt. The violet Pay button opened a confirmation dialog showing 100 test CKB, an estimated routing fee of 0.1, a maximum fee of 0.1 and a maximum total of 100.1. The creator confirmed once. The browser recorded one send request and displayed Paid after 4.842 seconds. Both sender and provider reported success and the invoice settled.

The tester’s channel increased from 0 to 100 test CKB. The paying channel fell from 700 to 599.9, which confirms a 0.1 fee. The creator’s other channel stayed at 29.53. Payments showed 629.43 sendable, down from 729.53. The other two channels were unchanged. All five channels were ready with no pending transfers.
