# frictionless
Usability testing for payment apps. See where users hesitate and reward feedback through Fiber.

[System design](docs/SYSTEM.md) · [Implementation checklist](PLAN.md) · [Approved UI](docs/design/README.md) · [CKB Keyway checks](docs/KEYWAY.md)

## Run it locally

Needs Node 24, Chrome and the PostgreSQL command-line tools. Create an empty `frictionless` database, copy `.env.example` to `.env` and check its `DATABASE_URL`, then:

```sh
npm ci
npm run dev
```

Open http://localhost:5173. KeyWay sign-in works only on addresses registered for the app, and this is the registered local one.

`npm run typecheck`, `npm test` and `npm run e2e` check a change. The last two start a throwaway database and contact no live services. Pushing to `main` deploys: see [deployment](docs/DEPLOY.md).
