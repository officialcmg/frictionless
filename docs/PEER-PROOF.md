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
| Payment | No funding, channel, invoice, quote or transfer attempted. No measured fee |

A peer connection lets nodes communicate. A payment needs funded channels. With zero channels neither account has usable capacity. For a 300 CKB attempt and 100 CKB follow-up, the peer needs at least 400 CKB available to send towards the tester after reserves. The creator also needs enough to send the rewards and routing fees. Confirm both directions and the actual route before accepting work. A deposit in a tester’s wallet does not establish that capacity.

## Reproduce the connection check

Use the disposable dependency setup in [KEYWAY.md](KEYWAY.md) and copy the contents of `probes/live/` into the lab. Run `node serve.mjs` there and `node verify.mjs` in another terminal. The server binds loopback only. For the independent native baseline, run `python3 /absolute/path/to/probes/live/peers.py` from the extracted official FNN 0.10.1 release directory containing fnn and config/testnet/config.yml.

Use isolated test profiles on /#creator and /#tester. Verify the identity-only message, start hosted Fiber and read balances. Under Operator setup review only the connection to the address below. Verify the dialog address before confirming Connect. Use Check peer connection to compare the peer key. Stop there.

- Peer address `/dns4/thomas.proxy.rlwy.net/tcp/31563`
- Peer key `0x022f73127b6f18d32c526c01b34f420dc37bf26e7d1014a88c5158ca2fb09a7906`
- Testnet chain `0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606`

## Operations

Railway project Frictionless, service fiber-peer, one replica, sleep disabled, restart policy ALWAYS. Set dockerfilePath to Dockerfile in the service settings. A rebuild using Railpack detection failed even with the file present. The Railway environment is named production. The pinned FNN template uses CKB testnet exclusively. Keep /data and FIBER_SECRET_KEY_PASSWORD together across deployments. Never replace either to fix a startup issue. Keep auto-accept disabled. Verify the original public key and loopback RPC after changes.

Initial deploy used `railway up . --path-as-root -s fiber-peer --detach` from [infra/peer](../infra/peer) linked to this project. Do not upload the repository root. For GitHub deployments use officialcmg/frictionless branch main, root /infra/peer and watch /infra/peer/** once those files exist on main. Do not run both a webhook and a separate deploy action.

Further tests require separate approval for funding and each transaction. Check the exact proposed amounts, reserves, peer identity, fees and channel visibility before approval. Never treat the probe’s sample numbers as authorization.
