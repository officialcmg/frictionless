# KeyWay integration notes · 16 December 2026

The checklist lives in [PLAN.md](../PLAN.md). This is the evidence and troubleshooting guide. All values below are testnet examples.

## What ran

Reviewed the [KeyWay source at e204678](https://github.com/officialcmg/ckb-keyway/tree/e204678eb8385a8099d48e77c2043301f97d8c09), including the React provider, hooks, dialog styles, browser signer, Fiber payment flow, server HTTP handlers, security model, live-test notes and SDK documentation. The upstream live-test notes describe KeyWay’s environment. Frictionless has not completed that run.

From the Frictionless root use a disposable directory. Tested with Node 24.2, npm and a locally installed Chrome. The exact SDK release depends on CCC 1.16.1. Keep amounts as bigint and target ES2020 or higher.

```sh
LAB=$(mktemp -d)
cp probes/check.mjs probes/probe.tsx probes/render.cjs "$LAB/"
cd "$LAB"
npm init -y
npm install --save-exact @ckb-keyway/react@0.2.21 @ckb-ccc/core@1.16.1 react@19.3.1 react-dom@19.3.1 @types/react@19.3.4 @types/react-dom@19.3.0 typescript@7.0.2 esbuild@0.28.2 playwright@1.60.0
node_modules/.bin/tsc --target es2022 --jsx react-jsx --module esnext --moduleResolution bundler --strict --skipLibCheck --noEmit probe.tsx
node check.mjs
```

The TSX file is a compile probe. The payment function is deliberately never called. Never wire it to a button. It checks method signatures, not runtime behavior or invoice validation. The SQLite probe uses a random ephemeral CCC signer and synthetic statuses. It rejects changed messages, reused challenges, cap overflow, duplicate dispatch, hash reuse, wrong hash and partial or duplicate settlement. It cannot prove a hosted signature, concurrency or money movement.

For dialog capture use an absolute path to a trusted checkout of the pinned KeyWay commit with dependencies installed. Run from the disposable directory. Use a separate output folder outside both projects, for example under the home directory.

```sh
export KEYWAY_REPO="$HOME/Developer/ckbuilder/fiber-hackathon/ckb-keyway"
git -C "$KEYWAY_REPO" rev-parse HEAD
export CAPTURE_DIR=$(mktemp -d "$HOME/frictionless-captures.XXXXXX")
node render.cjs
(
  cd "$KEYWAY_REPO"
  node --import tsx --test tests/{sdk-dialogs,channel-status,invoice-expiry,channel-openings,channel-evidence,fiber-actions,fiber-methods,send-limits-default-sdk,pending-transactions-sdk}.test.ts
)
```

The nine test files returned 38 passes. The capture script renders the published provider for login and OTP. The other seven scenes come from the upstream development gallery and its actual components, with example props and an in-memory daily-limit fixture. Requests are intercepted. No OTP was delivered, identity verified, transaction signed or channel opened. Chrome rendered 18 images across 1440×980 and 390×844. Login measured 420 px wide on desktop, common approval dialogs 460 px and mobile dialogs about 359 px. Height varies with content. Recheck gallery selectors and fixture injection if upgrading. Keep captures outside Git pending approval.

## Integration decisions and likely failures

**Origin and identity.** Register the app at [KeyWay dashboard](https://ckbkeyway.dev/dashboard). Match scheme, hostname and port, including localhost versus 127.0.0.1. A different app ID can mean a different wallet for the same email. Do not assume KeyWay demo balances exist here. The provider exposes browser login state. A user ID from a browser is insufficient for server authorization.

Use a server-generated, single-use challenge containing origin, app ID, nonce, purpose and short expiry. Explain the sign-in prompt. With the authenticated wallet call `signer.signMessage`, verify the exact issued bytes with `ccc.Signer.verifyMessage`, derive and bind the verified signer identity, then consume the challenge atomically and issue a secure HttpOnly session. Reject mismatched domains, addresses and stale nonces. Check the hosted signer in G2. Never extract KeyWay bearer tokens from storage. The extra sign-in approval is a proposed flow. If KeyWay offers an officially verifiable server assertion, test that simpler route first.

**Bundle and custody.** The browser probe bundle was about 19.6 MB unminified. Keep wallet code out of the initial landing page, inspect the optimized build and test slow loading. Start with hosted Fiber on testnet. KeyWay operates the hosted node and controls its node keys. Document this trust boundary. Do not describe it as fully self-custodial or silently switch to another node.

**Readiness.** Wait for wallet readiness, start Fiber explicitly and refresh channels. Filter ready native CKB channels. `canSend` reflects local balance and `canReceive` remote balance. Opening a sender channel does not establish the tester’s inbound liquidity. Totals cannot guarantee a route. Recheck after graph propagation, estimate the exact invoice, and distinguish a missing route from inadequate funds. Never require a deposit to become a tester.

**On-chain versus off-chain.** A deposit QR encodes the current validated testnet address. It is not a Fiber invoice. Use the actual SDK balance and CCC transaction preview for withdrawals. A standard CKB output can require 61 CKB of cell capacity. This is not a 61 CKB fee. Check actual script size, change and indexer confirmation. A channel close is asynchronous and separate from withdrawing or signing out.

**Reserves and consent.** Default channel funding can be 1,000 CKB. Show the preview’s actual values. The first CKB channel can require a separate 62 CKB fee reserve, plus network fees. First send can also introduce a daily-limit cell holding about 174 CKB. Do not hardcode any of these as a universal total. If `feeReserveError` is returned the channel already opened. Warn about force-close recovery, preserve its ID and seek support instead of opening it again. A hosted 24-hour threshold can require another email code. Keep KeyWay’s real signing, limit, reserve and closure dialogs.

**Payment contract.** The tester creates a Fibt invoice for a single reward. 300 CKB = 30,000,000,000 shannons = `0x6fc23ac00`. Expiry is hex seconds, e.g. `0xe10` for one hour. Refresh expired invoices only when safe. Parse and validate the exact invoice before estimating. Never accept a different asset or missing amount. Use the same explicit `max_fee_amount` for estimate and send. If the route or fee changes, repeat review. Ordinary Fiber payments have no built-in approval dialog. Use `approveFiberPayment` to display the exact recipient, amount, routing fee and cap and require an affirmative action. Closing the dialog declines.

**Recovery.** Reserve funds under a locked study row. Keep distinct reward and invoice-attempt rows. Atomically claim one dispatch with a unique hash before calling `payInvoice`. A browser crash between claim and send is ambiguous. On timeout, network loss or reload, retain the reservation and query the original hash with sender `fiber.node.getPayment` and recipient `fiber.getInvoice`. The SDK may wait about 120 seconds. Never infer failure from elapsed time. Only release or replace after definitive non-payment. For unknown status escalate to manual reconciliation. Repeated observations must be idempotent.

**Trust boundary.** Matching Success and Paid on two devices is useful pilot evidence. Browser data can be forged. A hash alone proves nothing about settlement. Do not expose a verified badge or make irreversible decisions based solely on that pair of client reports. G5 requires a trusted source or explicitly attributed confirmations.

## Source map at the pinned revision

- [Authentication](https://github.com/officialcmg/ckb-keyway/blob/e204678eb8385a8099d48e77c2043301f97d8c09/docs-site/content/docs/authentication.mdx) and [CCC signer](https://github.com/officialcmg/ckb-keyway/blob/e204678eb8385a8099d48e77c2043301f97d8c09/src/sdk/browser/keyway-signer.ts)
- [Fiber guide](https://github.com/officialcmg/ckb-keyway/blob/e204678eb8385a8099d48e77c2043301f97d8c09/docs-site/content/docs/fiber-payments.mdx) and [payment implementation](https://github.com/officialcmg/ckb-keyway/blob/e204678eb8385a8099d48e77c2043301f97d8c09/src/sdk/browser/fiber-payment.ts)
- [Dialog gallery](https://github.com/officialcmg/ckb-keyway/blob/e204678eb8385a8099d48e77c2043301f97d8c09/app/dev-modals/gallery.tsx) and [security model](https://github.com/officialcmg/ckb-keyway/blob/e204678eb8385a8099d48e77c2043301f97d8c09/docs/SECURITY_MODEL.md)

## Pilot sizing

[Earlier CKB Keyway testnet run](https://github.com/officialcmg/ckb-keyway/blob/e204678eb8385a8099d48e77c2043301f97d8c09/docs/TESTNET_EVIDENCE.md#L70) observed 901 local and 151 remote CKB per endpoint. Treat this as one example, never a guaranteed default. A wallet grant funds local operations only. Verify a chosen peer can supply at least 400 usable inbound CKB per new tester for a 300 reward and a potential 100 follow-up. Track concurrent obligations. A peer needs sufficient liquidity across all testers. Repeated one-way traffic depletes one side, so measure remaining capacity before the next study.

A 1,500 test CKB grant is an illustrative setup budget, not a fee quote. A 1,000 CKB channel, 62 reserve and possible 174 limit cell would leave roughly 264 before fees and change constraints. That setup cannot by itself pay the 1,701 CKB full study budget. Size researcher funding separately before opening. Only count confirmed, spendable capacity. Compare with direct on-chain payments at these amounts.
