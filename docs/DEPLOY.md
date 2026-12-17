# Deployment

A push to `main` deploys everything that changed. Vercel and Railway are each connected directly to the GitHub repository and watch `main`. Run the tests before pushing, because nothing else runs them. Testnet only.

| Part | Host | Deploys when these change |
|---|---|---|
| `apps/web` | Vercel | `apps/web`, `packages/contracts` (Vercel skips unaffected builds) |
| `apps/api` | Railway `api` | `apps/api/**`, `packages/**`, `package-lock.json` |
| `apps/worker` | Railway `worker` | `apps/worker/**`, `packages/db/**`, `package-lock.json` |
| `infra/peer` | Railway `fiber-peer` | Not connected to GitHub. See the rule below. |
| `infra/grants` | Railway `grants` | Not connected to GitHub. It holds the grant wallet key. See [setup](../infra/SETUP.md). |

**The peer is different.** It holds live channel state, so an app push must never restart it. If it is ever connected to GitHub, its watch path must be `/infra/peer/**`, with one replica and no overlap between deployments.

## Connected projects

| Host | Project | Address |
|---|---|---|
| Vercel | `chrismgs-projects/frictionless` | https://frictionless.chrismg.dev |
| Railway | `Frictionless`, environment `production` | https://api-production-bbac87a0.up.railway.app (`api`) |

## Railway settings

Railway's `railway.json` files are deprecated and stop working on 1 January 2027, so these are set on each service. Both services use the repository root, because they share `packages/`.

| Setting | `api` | `worker` |
|---|---|---|
| Branch | `main` | `main` |
| Build command | `node --version` | `node --version` |
| Pre-deploy command | `node packages/db/src/migrate-cli.ts` | none |
| Start command | `node apps/api/src/main.ts` | `node apps/worker/src/main.ts` |
| Health check | `/health` | none |
| Public domain | yes | no |

Node runs the TypeScript directly, so there is nothing to compile. The build command only stops Railway from running the root `build` script, which builds the web app.

Variables:

- Both: `DATABASE_URL=${{Postgres.DATABASE_URL}}` and `RAILPACK_NODE_VERSION=24`
- `api`: `WEB_ORIGIN=https://frictionless.chrismg.dev`, `KEYWAY_APP_ID`, `PORT=8080` (which the public domain points to) and `LINK_SECRET`, a random secret that study links are made from. Changing it breaks every link already shared, and the API won't start without it
- `api`: `PAYMENTS` is `off`, `on` or a list of user IDs. It decides who can pay, be paid and be set up, and our own services obey it too. `INTERNAL_TOKEN` is shared with `fiber-peer` and `grants`, which reference it as `${{api.INTERNAL_TOKEN}}`. Removing it stops all automatic setup at once and leaves existing channels and payments working

## Vercel settings

Root Directory is `apps/web`. Vercel installs only that workspace's packages, so everything its build needs, including types, must be listed in `apps/web/package.json`. [vercel.json](../apps/web/vercel.json) limits deployments to `main`, because sign-in only works on the registered address. Set `API_ORIGIN` (the `api` public address), `NEXT_PUBLIC_KEYWAY_APP_ID`, `NEXT_PUBLIC_FIBER_PEER` and `NEXT_PUBLIC_FIBER_PEER_ADDRESS` (our payment node's public key and address) for Production. All are read during the build, so redeploy after changing them.

The main address is `https://frictionless.chrismg.dev`, and `frictionless-seven.vercel.app` redirects to it. It is also an allowed origin in the [KeyWay dashboard](https://ckbkeyway.dev/dashboard).

## Order for a release that changes both sides

Vercel and Railway deploy separately and may finish in either order. Add an API change first and keep the old behavior until the web app stops using it. Migrations run before the new API starts, so the old API must still work with the new schema. The worker waits until the migrations it needs are in place.

## Check a deployment

1. `https://<web>/api/health` returns `{"ok":true}`, which proves web → API → database.
2. The response has `cache-control: private, no-store` and is never an `x-vercel-cache: HIT`.
3. After signing in, the cookie is `__Host-fl_session` with `Secure` and `HttpOnly`. After signing out, `/api/me` returns `{"user":null}`.
4. A POST sent straight to the Railway address without the web app's `Origin` returns 403.
