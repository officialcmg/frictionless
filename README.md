# Frictionless

**Find out why first-time users get stuck, one screen at a time.**

[Try Frictionless](https://frictionless.chrismg.dev) · [Watch the demo](https://youtu.be/_k2YRTJRnnY) · [Explore a sample report](https://frictionless.chrismg.dev/sample)

A wallet asks someone to move 1,000 CKB into a payment channel. They close the app. Did they think they were about to pay a 1,000 CKB fee?

Frictionless helps small product teams answer that question. Before trying a task, testers write down what they expect. Afterwards, they pin the part of the screen that shaped their decision and explain what happened. **An accepted attempt earns the same reward whether the tester finished or got stuck.**

The [sample report](https://frictionless.chrismg.dev/sample) illustrates the wallet example with fictional responses. You can read it without signing in.

## Try it on CKB testnet

The hosted app uses real Fiber payments on **CKB testnet**. Test CKB has no monetary value. You don't need to buy CKB or install a wallet to take a test.

| Run a study | Take a test |
| --- | --- |
| Open [My studies](https://frictionless.chrismg.dev/studies) and sign in with email. | Open [Explore tests](https://frictionless.chrismg.dev/explore) or follow an invitation. |
| Upload a screenshot with private information removed. Write one task and set a reward. | Choose a product you haven't used. On your first test, review the wallet prompt to set up payments. |
| Check the maximum cost and available funds. Publish publicly or share an unlisted link. | Record your prediction, try the task, then pin the moment that influenced your decision. |
| Review the response, accept useful feedback and approve the payment. Ask a paid follow-up if you need more detail. | Explain what happened and submit. Check **Payments → Earnings** for review and payment status. |

After changing the screen, run a retest with new people. Compare how many people in each group raised the same issue. Small groups can help you decide what to investigate next.

## Why Fiber?

A single test can lead to two payments, one for the original attempt and another for a follow-up. A tester can work with several teams. Reusing a Fiber channel lets each reward settle separately without an on-chain transaction for every answer.

![A researcher approves 100 test CKB plus a 0.1 CKB fee. The shared Fiber node routes 100 CKB to the tester’s wallet.](docs/fiber-diagram.png)

- **First use.** [CKB Keyway](https://ckbkeyway.dev) provides email sign-in and hosted wallet nodes. The pilot queues a one-time grant of 225 test CKB at sign-in. When a new tester opens a channel, their side contributes 100 test CKB and our peer contributes 600. After reserves, the tester can initially receive 500 test CKB.
- **Payment.** The tester’s wallet prepares an invoice for the reward. The researcher reviews the amount and routing fee, then confirms. The shared peer knows both private channels and forwards the payment using Fiber’s trampoline routing.
- **Confirmation.** The peer reports successful settlement to the API. If a reply gets lost, the app checks the existing payment. Each approval permits one send.

Opening a channel takes time and ties up funds on both sides. Reuse matters most when testers come back. The starter grant is a testnet subsidy, and the pilot has daily setup limits.

### What we verified

Our team made four payments through the hosted app. These are individual testnet observations. Times start at payment confirmation and exclude setup and researcher review.

| Test | Reward (test CKB) | Routing fee (test CKB) | Time |
| --- | ---: | ---: | ---: |
| First reward, researcher reloaded during payment | 300 | 0.30 | 4.32 s |
| Paid follow-up on the same channels | 100 | 0.10 | 6.03 s |
| Tester’s browser closed, hosted node online | 70 | 0.07 | 1.84 s |
| Team member took the test on a phone | 100 | 0.10 | 4.84 s |

[Read the test record](docs/PEER-PROOF.md) for the balance changes, failed attempts and recovery checks. Automated browser tests use a simulated wallet. The pilot has no mainnet support or formal dispute process.

## Run locally

Use Node.js 24, npm 11 and a running PostgreSQL server with `createdb` on your path. Run these commands from a fresh checkout.

```sh
git clone https://github.com/officialcmg/frictionless.git
cd frictionless
npm ci
createdb frictionless
cp .env.example .env
```

Generate a secret with `openssl rand -hex 32` and paste the result into `LINK_SECRET` in `.env`. Check that `DATABASE_URL` points to your local database. Keep `.env` private.

```sh
npm run dev
```

The dev script runs migrations, then starts the web app, API and background worker. Open **[http://localhost:5173](http://localhost:5173)**. Email sign-in uses this exact registered origin. If you use your own CKB Keyway app, register the origin and set both app ID variables to the same value.

Local payments default to `PAYMENTS=off`. The dev script does not start a Fiber peer or grant sender. Use the simulated wallet tests below to exercise the payment flow locally. For a separate testnet deployment, follow the [payment setup guide](infra/SETUP.md).

### Check a change

Install Google Chrome for the browser tests. The test scripts use `initdb` and `pg_ctl` to start a temporary PostgreSQL cluster by default. If you set `TEST_DATABASE_URL`, use a disposable database.

```sh
npm run typecheck
npm test
npm run e2e
```

## Repository guide

| Path | Responsibility |
| --- | --- |
| [apps/web](apps/web) | Next.js interface for studies, attempts, reports and payments |
| [apps/api](apps/api) | Fastify API for sign-in, permissions, study budgets and rewards |
| [apps/worker](apps/worker) | Background jobs, including releasing expired study places |
| [packages/db](packages/db) · [packages/contracts](packages/contracts) | PostgreSQL migrations and shared request and response types |
| [infra/peer](infra/peer) · [infra/grants](infra/grants) | Fiber routing, channel acceptance, settlement checks and starter grants |

[System design](docs/SYSTEM.md) · [Deployment](docs/DEPLOY.md) · [CKB Keyway integration](docs/KEYWAY.md) · [Design reference](docs/design/README.md) · [Implementation checklist](PLAN.md)
