# Frictionless · approved review V4

**The look changed on 17 December 2026.** The owner approved the design in [pull request 1](https://github.com/officialcmg/frictionless/pull/1), which lives in [theme.css](../../apps/web/app/theme.css). Review V4 below is still the reference for screens, steps and wording, but not for colours, type or decoration.

The owner marked UI design complete on 16 December 2026. This is a local visual reference, using illustrative data and simulated payments. Open [index.html](index.html) in Chrome, or serve this folder alone on localhost for clipboard testing. See [all 71 screen IDs](SCREENS.md). Use a fresh browser profile for repeatable fixture state. Saved notes are browser-local and excluded from the snapshot.

## Reproduction

- Compare the inner design frame without the review bar. Target 1440 × 980 and 390 × 844 CSS pixels, plus 1097, 1024 and 360 widths. Wait for fonts and image decoding. Use the same Chrome version and OS across comparisons.
- The source of exact measurements is [style.css](style.css), [story.css](story.css) and [money.css](money.css). The desktop frame caps at 1600 px, content at 1280 px, desktop header at 82 px and mobile header at 64 px. Standard cards use 14 px corners, 28 px desktop padding and 20 px mobile padding. Standard stack gap is 22 px. Preserve container queries.
- Inter, Instrument Serif italic and Georgia italic appear in the reference. Use the existing text and actual line breaks at target widths. Primary blue is #1d42f4, ink #131418 and paper #faf9f6.
- The original hero image comes from this project’s generated concept. The mockup clips it to show the portrait. Before shipping, separate the portrait and recreate the callout as accessible UI. Do not use the full mockup as a page background.
- Lucide, Inter and Instrument Serif notices are in assets/LICENSE-*. The CKB Keyway images are review fixtures from SDK 0.2.21 and commit e204678. Render actual SDK dialogs in the product. The sample QR, addresses and transactions are placeholders. Verify production redistribution rights before reusing any third-party art.
- The snapshot remains independent of deployed code. Do not publish this directory as part of the web app. The sample public report and unlisted links do not enforce permissions. Follow [the system design](../SYSTEM.md) for behavior, limits and security. Live fee and capacity values must replace illustrative numbers.

