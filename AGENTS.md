# Frictionless working agreement

**[PLAN.md](PLAN.md) is the implementation checklist and the single progress tracker.** Read it, [the system design](docs/SYSTEM.md) and [the integration notes](docs/KEYWAY.md) before working. Do not keep a second status list in this file.

1. Pick the first unblocked item on the critical path. State its ID, inspect the existing changes and confirm dependencies before coding. Work in small end-to-end slices.
2. Keep `- [ ]` until the acceptance check passes. For a blocker, append the observed failure, next experiment and owner to the open item. Continue independent work.
3. In the same change as the work, mark `- [x]` and add dated evidence such as a test command and result, sanitized trace, or reviewed artifact. Add newly discovered work under a stable ID. Reopen a check if it regresses.
4. At handoff, identify finished IDs, unverified assumptions and the next unblocked ID. A fixture, type check or SDK test cannot close a live integration item.

## Product and design

- A researcher pays for evidence of a first attempt. Stopping and succeeding qualify equally. Keep the first prediction immutable and follow-ups optional and separately paid.
- Use the actual KeyWay SDK for its dialogs. Keep the regular application in plain language. Explain wallet actions, risk, reserves and fees when a decision is needed.
- Use [approved review V4](docs/design/README.md) as the visual reference. Keep later drafts and private review notes outside the repository until approved. Check visual differences before merging. Never update baselines simply to pass CI.
- Testnet only. Never request secrets, collect OTPs in app code, log identifying payment data or send funds as part of an automated test. Live tests require authorized accounts and explicit consent to each transaction. Do not bypass SDK confirmation.
- Keep SDK identity, app session and study permissions separate. Never trust a client-supplied user ID or payment status. Keep private feedback and public summaries separate.
- Use the repository lockfile when present. Before an app exists, use the isolated probe instructions. Run affected checks, report skips and keep test records free of personal data.

