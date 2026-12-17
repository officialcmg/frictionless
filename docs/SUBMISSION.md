# Submission draft

A draft for the team to edit. Everything here was observed on testnet unless it says otherwise. Fill in the gaps marked **[team]**.

## In one line

Frictionless pays first-time users to try one screen of your app and show you exactly where they got stuck.

## The problem

Payment apps lose people at the first unfamiliar screen. The people who could explain why have already left, and teams that know their own product too well can't see it. Asking friends gets polite answers. **[team: add one real example from your own product]**

## What it does

1. A team picks one screen, writes one task and sets a reward.
2. A tester who has never used the product says what they *expect* to happen. That first impression is saved and can't be changed.
3. They try it, mark the spot that influenced them and say what happened. **Getting stuck pays the same as finishing.**
4. The team accepts the attempt and pays. The reward arrives in seconds.
5. The team can buy one follow-up answer, write up findings, share a report without private details, and retest the fixed screen with new people.

## Why Fiber

Rewards are small, go to many people and should arrive while the tester still cares. One payment account receives every later reward without another on-chain transaction.

| Measured on testnet, 17 December 2026 | Result |
|---|---|
| 300 CKB reward, from approval to confirmed | 4.3 seconds, 0.3 CKB fee |
| 100 CKB follow-up, from approval to confirmed | 6.0 seconds, 0.1 CKB fee |
| Starter funds for a new tester, from sign-in to confirmed | 45 seconds, nothing to click (includes our own one-time manual check) |
| Brand new tester, from one wallet approval to the test opening | 48 seconds, one approval |

Details and limits are in the [test record](PEER-PROOF.md). These are single runs, not averages.

## What was hard

- **A new tester has an empty wallet and can't be paid.** We send the network costs at sign-in, and our payment node opens its side of the channel. The server allows one of each per person, with daily limits.
- **Testers' channels are private, so a payer can't find them.** Payments go through our node, which knows the last step.
- **A lost reply must never become a second payment.** Each approval can be used once. After a reload or a timeout the app looks the payment up, and neither side can undo what the other saw.

## What's real and what isn't

- Live: sign-in, studies, attempts, reviews, findings, shared reports, retests, rewards and follow-ups, on CKB testnet.
- Payments are limited to a few test accounts for now. Testnet CKB has no value.
- Sign-in and wallets come from CKB Keyway, a separate project. Keyway runs the hosted Fiber nodes and holds their keys.
- The example report at `/sample` is made up and says so.
- Nobody outside the team has taken part yet. **[team: update after the pilot]**

## Demo, about three minutes

1. **Landing page** (15 s). "Getting stuck pays the same as finishing."
2. **Create a study** (40 s). One screen, one task, 300 test CKB. Show the spending limit, then copy the link.
3. **Tester, second browser** (60 s). Sign in, click Start test, type an expectation, get stuck, mark the spot, send. Point out that they're done and never come back to collect.
4. **Accept and pay** (30 s). Show the exact fee before approving, then Paid. Reload to show there's no second Pay button.
5. **Finding and report** (25 s). One finding, the shared link opened signed out, with no names or quotes.
6. **Close** (10 s). "Fix the screen, then retest it with new people."

Use a tester account that is already set up. A new one adds a minute or two the first time. Have the recorded run ready in case testnet is slow.

## Before submitting

- [ ] **[team]** Submission fields and video length from the organizer
- [ ] **[team]** Contact address for disputes
- [ ] **[team]** Try it on a real phone
- [ ] Record the demo
- [ ] Open every link signed out
