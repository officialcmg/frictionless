# Testnet payment setup

## Switch-on plan

Keep the API token unset until both services are verified and the owner approves activation. Use one replica of each, with no overlapping deploys. No grant key or internal token belongs in Git, a Docker build argument, a browser, a command line or a log.

1. Build both images first. Use service roots `/infra/peer` and `/infra/grants`. Keep the peer independent of app pushes. Keep the original digest-pinned stock Fiber 0.10.1 binary and config. Stock pending rows hardcode both the public and one-way flags to false. The acceptor ignores those flags. The app requests private channels, but an approved node could request a public or one-way channel. The same API approval, amount checks and limits apply. Keep native auto-accept at zero.
2. Before replacing the peer, check there are no unfinished openings or pending transfers. Privately record its public key, funding lock, two channel IDs, outpoints and balances. Stop the old writer cleanly, take an encrypted offline volume backup, and keep the original volume, `FIBER_SECRET_KEY_PASSWORD`, TCP proxy and port. Never run two writers or start from an empty volume. Keep RPC on loopback. The service requires the original keys, RocksDB store, peer ID and testnet chain. Wait for both original channels to reconnect and match the recorded state before enabling setup. If checks fail, stop and investigate. Roll back the image on the same current volume, never automatically restore stale channel state or force-close.
3. Give the grant worker its own persistent volume at `/data` and only that service the `GRANT_WALLET_KEY` secret. On both workers set `API_URL` to the private API origin without a trailing slash and `INTERNAL_TOKEN` to the same random secret. Set `ACCEPT_CHANNELS=true` and `ACCEPT_PAY_CHANNELS=true` on the peer for both roles. Configure these before the peer restart, keeping the API token off. The API must reject all internal work until its token matches. Neither worker needs a public HTTP endpoint.
4. Sign-in automatically queues a one-time 225 test CKB grant, even before a node is known. Starting a test gets priority and leads to wallet approval. The API reserves the last 10 of 40 daily grants for people who started a test. Review the queue before activation. For a limited pilot, first restrict both leasing and approvals at the API. A UI restriction alone cannot stop queued grants. Only then enable the matching API token. Check one fresh tester and one researcher, including grant confirmation, wallet approvals, readiness and recovery. Broaden access only with owner approval. A researcher funds more than 100 CKB and receives 100 from the peer. A tester funds exactly 100 and receives 600 of peer funding, of which 500 is usable inbound. Both amounts are channel contributions, not reward credits.
5. To stop quickly, stop the grant worker and revoke the API token. Leave Fiber running. Existing payments and channels do not require the setup worker. A dispatch already authorized may finish. Reconcile signed grants by hash, preserve both journals, and check pending openings before resuming. An uncertain accept consumes a slot until manually reconciled. Never replay an accept. A 404 on the acceptance notice ends notification retries. A 409 on signing quarantines those bytes and returns to leasing.

The peer polls every two seconds. It reports `/internal/channels/ended` for a matching `Closed / FUNDING_ABORTED` without a funding outpoint, or after an observed unfunded negotiation disappears from both pending and historical listings on two consecutive polls. A funded, ready or ambiguous opening never gets an automatic reset. The API allows five attempts total. Keep the peer and grant journals on their respective volumes across restarts.

## Capacity on 17 December 2026

Read-only checks found 98,774.99999072 test CKB in the grant wallet and 9,299.99999508 on the peer outside its two ready channels. At 600 per tester, budget for 13 more testers while retaining at least 1,300 plus fees. Researcher channels use 100 each. The acceptor checks before each opening, so pause intake before reaching the planning floor. It allows at most three simultaneous openings and two live channels per remote node.

No top-up is needed for a small pilot. Before a 40-tester day, recommend a separately approved 18,000 test CKB transfer to the verified peer funding lock. That leaves roughly 3,300 on the peer after 40 tester channels, or 1,800 after 15 additional researcher channels, before fees. Forty starter grants use 9,000 plus fees. Keep at least 5,000 in the grant wallet. Use a dedicated plain secp256k1 change cell and pause the worker before any manual transfer. Multiple small cells are not combined. Never fund mainnet.

## Local checks

Use Node 24 with the root workspace installed. The grant service has its own lockfile. The database harness creates a disposable cluster when TEST_DATABASE_URL is unset.

```sh
(cd infra/grants && npm ci --ignore-scripts)
node --test infra/grants/worker.test.mjs infra/peer/acceptor.test.mjs
env -u TEST_DATABASE_URL node scripts/with-postgres.mjs node --test infra/setup-contract.test.mjs apps/api/test/setup.test.ts
```

For the offline node test, use the stock 0.10.1 release for your platform or build its unmodified tag. Use a clean temporary directory. The fixture helper only reads public testnet block and contract metadata. Run it once, or supply an existing fixture directory. The test itself uses synthetic cells, loopback-only nodes and no funded key. It stops at the unsigned transaction.

```sh
lab=$(mktemp -d)
git clone --depth 1 --branch v0.10.1 https://github.com/nervosnetwork/fiber.git "$lab/fiber"
(cd "$lab/fiber" && CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -p fiber-bin)
export FNN="$lab/fiber/target/debug/fnn"
export FNN_TEMPLATE="$lab/fiber/config/testnet/config.yml"
export CKB_FIXTURES="$lab/fixtures"
node infra/peer/fixtures.mjs
node --test infra/peer/loopback.test.mjs
```

## Single-account pilot

Set `SINGLE_PILOT=true` on both services before starting them and keep researcher acceptance off. Both start locked. After verifying the original channels, privately match the approved user's receive setup in the API database. Write just that setup UUID to the grant volume at `/data/pilot-grant` and just its verified node ID to the peer volume at `/data/pilot-node`. Each journal allows one dispatch only, even after restart. Leave the files absent when no pilot has been approved. Use Railway's reference `${{api.INTERNAL_TOKEN}}` on both services.
