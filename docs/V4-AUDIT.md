# V4 visual audit · 17 December 2026

**Q1 remains open.** This is a snapshot of the local production builds with the in-progress study and payment code. The deployed site was not used. The approved V4 files were left unchanged.

Chrome 159.0.8154.59 rendered all 71 references at 1440 × 980, 1097 × 828, 1024 × 980, 390 × 844 and 360 × 844 CSS pixels, at 1×. The audit captured 40 corresponding app states at those widths, including 13 combined states. Thirty designs have no reachable counterpart and one signing prompt remains unverified. The app captures include alternate presentations of the same route. None passed at all five widths.

## What to fix first

1. Restore the signed-in shell. V4 shows Payments and a profile avatar. The app shows Earnings and Sign out. The mobile header is 114 instead of 108 px at 390, moving the page below it. Match the header once before adjusting individual pages.
2. Check capacity before participation and funding before publication. Screens 42, 51 and 53 affect whether a tester can receive an earned reward. Keep accurate fee calculations and separate acceptance from actual payment.
3. Restore the study and reward layouts. Keep native editable inputs, focus behavior, assistive labels, upload privacy checks, consent and keyboard pinning. A drawn input becoming editable is expected. The dimensions and spacing still need verification.
4. Resolve missing destinations and state screens. Signed-in account, payment management, paid follow-ups, report sharing and retests cannot be certified from a screenshot of another page.

## Reading the evidence

The five numbers are raw differing pixels in descending viewport width. Zero means the entire page matched. A dash means no capture. Differences include unequal page dimensions, varied text, randomized links, participant data and SDK backdrops. They are not counts of defects. Treat content differences separately and compare matching fixtures before signing off. The three SDK entry states use live SDK components with local fixture responses, while V4 embeds static images. No email or live transaction was sent.

Seven browser journeys passed with a disposable database and isolated test wallets. Two additional runs checked the default study budget and recipient receipt path. The study fixtures use two testers and a separate Account recovery study. The payment tests use a simulated wallet. Extra captures included the finding editor, clarification reply, grant-free reward preparation, sender confirmation, paid earnings and saving state. A fresh page per width confirmed Home after resizing caused raster differences. The 360 px report overflow from the earlier build is fixed. Do not reproduce clipped controls or split words from V4.

| ID and reference | Classification | 1440 / 1097 / 1024 / 390 / 360 | Findings |
|---|---|---|---|
| [01 Home](design/index.html#home) | Mobile | 0 / 0 / 0 / 3 / 9243 | Desktop exact at all three widths on fresh loads. Three funnel pixels differ at 390. At 360 the app keeps the logo and actions on one line where V4 clips Sign in. Preserve legibility. |
| [02 Email sign-in](design/index.html#login) | SDK | 3254133 / 1866948 / 1619541 / 946510 / 862631 | The real email field opens, takes focus and accepts typing. V4 uses a flattened SDK image over a different backdrop. Compare the live modal separately from the page behind it. |
| [03 Confirmation code](design/index.html#otp) | SDK | 3230290 / 1831599 / 1596213 / 935385 / 855108 | The real six-digit input renders with a fixture email. The mock screenshot, email, backdrop and vertical position differ. |
| [04 Incorrect code](design/index.html#wrong) | SDK | 3197847 / 1803027 / 1563191 / 924942 / 843906 | An intercepted invalid-code response shows the real error state. Message and modal positioning differ from the static image. |
| [05 Verify account](design/index.html#identity) | Unverified | — | The app calls the SDK to sign the session challenge. The real signing prompt was not reached with an offline account. Do not count the V4 image as proof. |
| [06 My studies](design/index.html#studies) | Layout | 570356 / 503799 / 394028 / 248142 / 255607 | The header and review summary differ. Closed replaces Completed. Match the status tabs and summary spacing. Row counts depend on the seeded studies. |
| [07 First study](design/index.html#empty) | Layout | 16091 / 15804 / 15796 / 44626 / 43192 | The headline and card align on desktop. Restore See an example beside the primary button and link it to the sample report. |
| [08 Create · Task](design/index.html#brief) | Controls | 329779 / 307616 / 304781 / 294247 / 270692 | Keep working fields, upload and privacy confirmation. At 1440 the single-line controls are 52 vs 50 px tall and the task box is 124 vs 98. The image card is 136.5 px taller. Match the default geometry and allow expansion for long text. |
| [09 Create · Participants](design/index.html#audience) | Controls | 259623 / 253630 / 251152 / 277504 / 258560 | The device selector works. Two-column controls are 236 vs 241 px wide at 1440. Missing balance and readiness information shortens the budget. At 360 the transient Saving… header overflows by 1 px. Keep the computed fee. |
| [10 Create · Review](design/index.html#publish) | Layout | 217385 / 198009 / 193025 / 70011 / 66838 | The summary starts 44.5 px lower on desktop. The budget lacks pre-launch availability and payment navigation. Keep the calculated cap and maximum. |
| [11 Invite testers](design/index.html#invite) | Layout | 252277 / 326337 / 225602 / 188423 / 178069 | An added back link moves the title and share card down 60 px. Preserve working copy and link replacement while restoring the approved hierarchy. |
| [12 Explore tests](design/index.html#browse) | Data | 293331 / 243124 / 227779 / 356195 / 332976 | The desktop heading and first card bounds align. One seeded test replaces multiple examples. Recheck with matching rows, devices and full states after correcting the shared header. |
| [13 Study invitation](design/index.html#intro) | Layout | 455944 / 401943 / 369782 / 240885 / 235612 | Consent and the payment availability warning are inside the invitation. The first card is about 200 px taller on desktop. Keep the warning accurate. |
| [14 Before you click](design/index.html#predict) | Controls | 114248 / 118402 / 115346 / 108367 / 97511 | The heading aligns. The app shows two steps instead of three, omits the device and changes the prompt. Preserve the editable prediction and save behavior. |
| [15 I got stuck](design/index.html#stuck) | Controls | 724224 / 621291 / 589521 / 371126 / 337333 | The task link, keyboard guidance and radio controls shift the first answer card down about 251 px. Keep keyboard pin placement and fit instructions into the approved layout. |
| [16 I finished](design/index.html#done) | Controls | 722861 / 619962 / 558759 / 371447 / 322102 | The same extra task and pin content shifts the finished path. Preserve optional pinning and the real outcome toggle. |
| [17 Attempt received](design/index.html#sent) | Layout | 7351 / 7056 / 7051 / 30532 / 30078 | Copy and notice geometry align on desktop. The shared header and small icon differences remain. The mobile header moves the card down. |
| [18 Paid follow-up](design/index.html#more) | Missing | — | No separate paid follow-up form was found. The clarification reply does not create a second paid task. |
| [19 Reward received](design/index.html#earned) | Combined | 180526 / 171810 / 170538 / 93038 / 88094 | The received amount appears in a reward detail card. V4 has a separate receipt notice with the amount as the headline. |
| [20 Findings](design/index.html#report) | Layout | 567616 / 432639 / 412468 / 266224 / 248539 | The report adds editable findings and counts. V4 has a share action and evidence and retest links. Preserve real authoring and restore the report hierarchy. |
| [21 Responses](design/index.html#responses) | Layout | 442117 / 408458 / 330331 / 193879 / 180303 | The study back link shifts the title and roster down 60 px. Participants use numbers and lack V4 avatars. Keep identities private and match row structure. |
| [22 Review evidence](design/index.html#review) | Layout | 196301 / 275973 / 205277 / 217027 / 193525 | The evidence columns start in the right place. The profile strip is missing and acceptance records a debt before payment. Keep that distinction clear. |
| [23 Ask a follow-up](design/index.html#ask) | Missing | — | No researcher action for an optional separately paid question. Clarification is a different operation. |
| [24 Confirm payment](design/index.html#pay) | Layout | 387500 / 328624 / 332961 / 339963 / 304504 | The approval dialog is 455 × 609 vs 455 × 584 on desktop and 354 × 532 vs 358 × 496 at 390. Retain exact live totals, keyboard dismissal and focus trapping. |
| [25 Payment pending](design/index.html#pending) | Combined | 683130 / 592810 / 471365 / 386669 / 346449 | Payment progress is inline in the evidence page. V4 uses a dedicated checking notice. Keep the duplicate-send protection. |
| [26 Payment receipt](design/index.html#paid) | Combined | 663642 / 553138 / 475556 / 370604 / 334466 | Recipient confirmation shows inline on the evidence page. The standalone receipt and its breakdown are absent. |
| [27 No payment route](design/index.html#failed) | Combined | 669694 / 523215 / 454506 / 366601 / 327145 | The simulated no-route error appears inline. Restore the recovery notice and actions without initiating a retry. |
| [28 Payouts](design/index.html#payments) | Layout | 587332 / 466447 / 430585 / 133269 / 127684 | The back link shifts the summary by 60 px. The roster uses View attempt and numbered rows. V4 includes direct receipt actions and a different summary. |
| [29 Share report](design/index.html#share) | Missing | — | No permissioned findings link, public preview or disable-link dialog. Copying a study invitation is a different action. |
| [30 Public report](design/index.html#public) | Mobile | 0 / 0 / 0 / 4990 / 4682 | Desktop exact at all three widths. Only header pixels differ at 390 and 360. The local narrow header now fits. Do not reintroduce the broken V4 wordmark. |
| [31 Compare retest](design/index.html#retest) | Missing | — | No original versus revised comparison or retest destination. |
| [32 Payments](design/index.html#balance) | Missing | — | No Payments overview, dual balances, activity list or payment tabs. Only Earnings is reachable. |
| [33 Add funds](design/index.html#deposit) | Missing | — | No app deposit address or QR screen. |
| [34 Prepare payments](design/index.html#prepare) | Missing | — | No channel preparation page with wallet contribution, reserve and fee breakdown. |
| [35 Daily limit](design/index.html#limit) | Missing | — | No app path to invoke the SDK daily limit during setup. |
| [36 Activate payments](design/index.html#funding) | Missing | — | No app path to the SDK funding confirmation. |
| [37 Additional verification](design/index.html#code) | Missing | — | No setup flow to trigger additional payment verification. Email sign-in is separate. |
| [38 Close channel](design/index.html#close) | Missing | — | No app path to the SDK channel close prompt. |
| [39 Withdraw](design/index.html#withdraw) | Missing | — | No withdrawal destination and amount form. |
| [40 Confirm withdrawal](design/index.html#send) | Missing | — | No withdrawal flow to trigger the SDK confirmation. |
| [41 Account](design/index.html#profile) | Missing | — | Sign out replaces the account avatar. No account details or display name route. |
| [42 No receiving capacity](design/index.html#blocked) | Combined | 241441 / 184277 / 180459 / 103653 / 93983 | A simulated capacity failure appears after acceptance in reward setup. V4 blocks entry before the tester does the work. This is a behavior gap. |
| [43 Study full](design/index.html#expired) | Layout | 8378 / 8091 / 8070 / 29546 / 29156 | The title, body and Back to tests action are present. The shared header and body glyphs differ. Mobile content starts lower. |
| [44 Request clarification](design/index.html#clarify) | Combined | 994231 / 796105 / 644799 / 451552 / 405115 | The clarification textarea opens inline in evidence review instead of the dedicated narrow form. Keep the original evidence accessible. |
| [45 Waiting for responses](design/index.html#waiting) | Combined | 639875 / 493571 / 460506 / 199144 / 185261 | The waiting notice is nested under the study heading and tabs. It is 1280 vs 700 px wide on desktop and begins about 281 px lower. |
| [46 Reserve failed](design/index.html#reserve) | Missing | — | No channel reserve failure or recovery view. |
| [47 Opening channel](design/index.html#opening) | Missing | — | No opening-channel progress view. |
| [48 Lost connection](design/index.html#offline) | Combined | 1235555 / 1099526 / 971929 / 552716 / 500621 | Submission failure leaves the editable form and an inline error. V4 uses a dedicated saved-draft notice. Reload preserved the draft. |
| [49 Expired invoice](design/index.html#retry) | Missing | — | No distinct expired-invoice page. The payment state machine can require another invoice, but the UI lacks this explanation. |
| [50 Approval cancelled](design/index.html#decline) | Combined | 674223 / 528444 / 461096 / 369010 / 331256 | Cancel and Escape leave the payment unsent and show inline copy. The separate cancellation notice is absent. |
| [51 Study consent](design/index.html#consent) | Combined | 588106 / 565412 / 490424 / 267454 / 276875 | Agreement checkboxes work on the invitation. There is no pre-task capacity check or dedicated readiness summary. Never show readiness until verified. |
| [52 Follow-up received](design/index.html#received) | Missing | — | No paid follow-up acknowledgement. The clarification reply is unpaid and returns to the standard submission screen. |
| [53 Insufficient funds](design/index.html#insufficient) | Missing | — | No launch-time insufficient-funds view or working balance link. |
| [54 Withdrawal pending](design/index.html#confirmed) | Missing | — | No withdrawal progress or confirmation page. |
| [55 Confirm receipt](design/index.html#reconcile) | Layout | 201221 / 193707 / 192493 / 103038 / 96826 | The tester can check the balance, but the expected amount, invoice suffix and invoice status are not grouped as in V4. Keep the verification step. |
| [56 Account recovery · Responses](design/index.html#recovery) | Combined | 640503 / 494515 / 461460 / 189949 / 173049 | The Account recovery study uses the same full-width nested waiting layout as 45. The approved narrow waiting card is absent. |
| [57 Account recovery · Invite](design/index.html#recoveryInvite) | Layout | 345802 / 461568 / 320760 / 267670 / 251496 | The generic published-study invitation replaces the compact returning-study share card. The title starts 50 px lower at 1440. |
| [58 Account recovery · Preview](design/index.html#recoveryPreview) | Layout | 255937 / 247499 / 246663 / 188964 / 208420 | Owner preview uses the general invitation with an owner warning and lacks the V4 back link. Keep self-participation disabled. |
| [59 Earnings](design/index.html#earnings) | Layout | 186879 / 229311 / 182518 / 188695 / 177479 | Earnings is a standalone page rather than a tab in Payments. Desktop summary width matches, but the page title, tabs and list hierarchy differ. |
| [60 Study spending](design/index.html#spending) | Missing | — | No cross-study spending tab. The single-study payout list is separate. |
| [61 Manage payments](design/index.html#manage) | Missing | — | No payment capacity management view. |
| [62 Move to wallet](design/index.html#returnFunds) | Missing | — | No return-to-wallet review page. |
| [63 Transfer pending](design/index.html#closing) | Missing | — | No pending channel settlement page. |
| [64 Reward details](design/index.html#rewardDetail) | Combined | 145609 / 140202 / 138239 / 66028 / 62562 | Opening a received reward returns to the attempt card. The amount is present, but the dedicated reference, destination rows and earnings action are absent. |
| [65 Edit display name](design/index.html#editName) | Missing | — | No editable display name dialog. |
| [66 How balances work](design/index.html#safety) | Missing | — | No explanation of the two balances and reserves. |
| [67 Funds received](design/index.html#receivedFunds) | Missing | — | No deposit confirmation screen. |
| [68 Payments ready](design/index.html#readyFunds) | Missing | — | No payment setup completion screen. |
| [69 Reward in review](design/index.html#reviewing) | Missing | — | No separately paid follow-up under review in Earnings. |
| [70 Payments · New account](design/index.html#starter) | Missing | — | No new-account Payments overview. |
| [71 First payment · In review](design/index.html#attemptReview) | Combined | 165029 / 141497 / 141207 / 93006 / 80834 | Clicking the in-review reward repeats Feedback sent. V4 gives the amount, status and an Earnings return path in a dedicated view. |
