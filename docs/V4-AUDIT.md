# V4 visual audit · 17 December 2026

**Q1 remains open.** This is a snapshot of the local production builds with the in-progress study and payment code. The deployed site was not used. The approved V4 files were left unchanged.

Chrome 159.0.8154.59 rendered all 71 references at 1440 × 980, 1097 × 828, 1024 × 980, 390 × 844 and 360 × 844 CSS pixels, at 1×. The audit compared 65 app presentations at each width, including shared and inline states. Six SDK prompts have reference images only. No captured screen matched all five widths. No horizontal document overflow was measured in the 325 app captures.

## Owner-approved layout changes

The current build supersedes V4 for the shared 82 px header, 30 px logo, 15 px menu, consistent side margins, full-width behavior above 1600 px and 700 px message cards. Keep the expanded sample report with the screen, pins, quote and suggested change. Screen 30 is the separate public report. Differences caused by these decisions are expected.

## Remaining checks

1. Screens 13 and 58 were corrected after these captures. Chrome verified each amount and unit on one line for both tester and owner at 360 and 390 px.
2. Compare matching content and account names before explaining residual differences. Check the transient saving state on 09 and the zero-balance state on 70 separately.
3. Review the inline payment flows. Screens 69 and 71 now have dedicated detail views. Keep editable fields, accessible controls and safety disclosures.
4. Verify the six SDK prompts during authorized wallet operations. No live payments or wallet approvals were performed for this audit.

## Reading the evidence

The five numbers are raw differing pixels in descending viewport width. Zero means the entire page matched. A dash means no capture. Differences include unequal page dimensions, varied text, randomized links, participant data and SDK backdrops. They are not counts of defects. Treat content differences separately and compare matching fixtures before signing off. The three SDK entry states use live SDK components with local fixture responses, while V4 embeds static images. No email or live transaction was sent.

The browser journeys used a disposable database, local study data, simulated payments and injected error states. The retest uses two fixture reports. The public report comparison uses the shared link view. The marketing sample has a separate layout.

| ID and reference | Classification | 1440 / 1097 / 1024 / 390 / 360 | Findings |
|---|---|---|---|
| [01 Home](design/index.html#home) | Layout | 774150 / 733733 / 699878 / 249866 / 234117 | The home page has revised margins and navigation. Compare the hero and sections below it independently. Keep the logo intact at 360. |
| [02 Email sign-in](design/index.html#login) | SDK | 3250005 / 1890853 / 1646823 / 945557 / 861581 | Real email dialog over the current home page. The reference uses a captured SDK image. |
| [03 Confirmation code](design/index.html#otp) | SDK | 3226320 / 1855373 / 1623516 / 934386 / 853979 | Local code-entry fixture. The dialog backdrop and email text differ. |
| [04 Incorrect code](design/index.html#wrong) | SDK | 3194011 / 1826550 / 1590563 / 923972 / 842858 | Local invalid-code fixture. Check the SDK error and the surrounding page separately. |
| [05 Verify account](design/index.html#identity) | Unverified | — | Wallet identity approval was not captured. |
| [06 My studies](design/index.html#studies) | Data | 570931 / 497176 / 387404 / 234748 / 239297 | Account avatar and study rows depend on the signed-in fixture. Match status filters and row spacing with identical data. |
| [07 First study](design/index.html#empty) | Layout | 7750 / 262 / 259 / 3146 / 3128 | The recommended starting task is present. Compare the empty-state card and avatar. |
| [08 Create · Task](design/index.html#brief) | Controls | 324654 / 298604 / 291267 / 263409 / 241358 | Real upload, validation, privacy acknowledgement and editable fields change the form height. |
| [09 Create · Participants](design/index.html#audience) | Controls | 252561 / 244309 / 241365 / 287622 / 268087 | Reward controls are editable. The fee estimate changes the total. Check autosave separately at 360. |
| [10 Create · Review](design/index.html#publish) | Layout | 263241 / 233672 / 227331 / 98425 / 93414 | Review includes the calculated budget and a disclosure about approval before sending. |
| [11 Invite testers](design/index.html#invite) | Data | 59061 / 109715 / 51568 / 101148 / 94101 | Published link and access mode are generated. Compare invitation actions and card size. |
| [12 Explore tests](design/index.html#browse) | Data | 292807 / 235324 / 219995 / 340863 / 317467 | Available studies and counts differ. Check each tile with equal content. |
| [13 Study invitation](design/index.html#intro) | Layout | 505137 / 436041 / 402218 / 218050 / 207585 | The invitation shows actual eligibility and payout availability. |
| [14 Before you click](design/index.html#predict) | Controls | 117401 / 117558 / 114523 / 109519 / 98610 | Real prediction field and form actions replace the drawn controls. |
| [15 I got stuck](design/index.html#stuck) | Controls | 712617 / 609812 / 579073 / 352527 / 345358 | Interactive pin, description and explanation fields affect the evidence layout. |
| [16 I finished](design/index.html#done) | Controls | 727454 / 620216 / 558961 / 372209 / 323201 | Finished path uses the editable evidence form and optional pin. |
| [17 Attempt received](design/index.html#sent) | Layout | 7701 / 214 / 213 / 3090 / 3072 | Submission notice links to earnings. Do not show a settled reward before confirmation. |
| [18 Paid follow-up](design/index.html#more) | Controls | 140905 / 123271 / 119915 / 125170 / 112758 | Optional follow-up uses the saved question and an editable reply. |
| [19 Reward received](design/index.html#earned) | Combined | 164252 / 146397 / 145881 / 82231 / 77623 | The settled reward opens the earnings detail view, also used for 64. |
| [20 Findings](design/index.html#report) | Data | 594075 / 444351 / 421514 / 320195 / 295790 | The report uses two participants, with editable findings and sharing controls. |
| [21 Responses](design/index.html#responses) | Data | 447972 / 407072 / 328993 / 172911 / 163110 | Responses use numbered participants and actual outcomes. |
| [22 Review evidence](design/index.html#review) | Layout | 254960 / 329359 / 254245 / 206718 / 185672 | Review shows saved evidence and the participant’s prediction with review actions. |
| [23 Ask a follow-up](design/index.html#ask) | Controls | 204086 / 43429 / 41943 / 29554 / 28745 | Editable follow-up question and reward terms depend on the selected participant. |
| [24 Confirm payment](design/index.html#pay) | Combined | 481637 / 370254 / 363350 / 339331 / 303772 | Payment approval appears in the evidence review. Compare the amount, fee and action placement. |
| [25 Payment pending](design/index.html#pending) | Combined | 688653 / 594999 / 470074 / 379627 / 339246 | Pending status stays in the response while the app waits for confirmation. |
| [26 Payment receipt](design/index.html#paid) | Combined | 695920 / 636485 / 498858 / 387927 / 349729 | The receipt appears in the reviewed response. |
| [27 No payment route](design/index.html#failed) | Combined | 675296 / 527379 / 453220 / 359174 / 320307 | Failed route is presented inline. Recovery actions depend on the payment state. |
| [28 Payouts](design/index.html#payments) | Data | 769554 / 543215 / 487812 / 137424 / 131147 | Study payouts reflect the fixture’s actual number of accepted attempts. |
| [29 Share report](design/index.html#share) | Layout | 1186247 / 1005304 / 879419 / 618696 / 557354 | Compare the share dialog over the live report, including copy and disable actions. |
| [30 Public report](design/index.html#public) | Data | 259522 / 85853 / 82217 / 123115 / 165137 | Actual shared report with one response. The expanded marketing sample is a different page. |
| [31 Compare retest](design/index.html#retest) | Layout | 37303 / 125085 / 29513 / 144802 / 56750 | Comparison uses matching findings from two studies. The app adds a change action and reports sample sizes. |
| [32 Payments](design/index.html#balance) | Data | 201337 / 285163 / 158579 / 102987 / 95913 | Payment overview uses simulated balances and recorded activity. |
| [33 Add funds](design/index.html#deposit) | Controls | 139326 / 164114 / 128724 / 120350 / 113622 | The deposit QR and address are fixture values. Compare placement and copy action. |
| [34 Prepare payments](design/index.html#prepare) | Controls | 87103 / 115830 / 79060 / 76942 / 72491 | Payment setup uses wallet-derived amounts and reserve information. |
| [35 Daily limit](design/index.html#limit) | Unverified | — | SDK limit approval was not captured. |
| [36 Activate payments](design/index.html#funding) | Unverified | — | SDK funding approval was not captured. |
| [37 Additional verification](design/index.html#code) | Unverified | — | SDK verification-code prompt for funding was not captured. |
| [38 Close channel](design/index.html#close) | Unverified | — | SDK close approval was not captured. |
| [39 Withdraw](design/index.html#withdraw) | Controls | 84882 / 81810 / 79027 / 64447 / 56185 | Withdrawal uses real amount and address controls with validation. |
| [40 Confirm withdrawal](design/index.html#send) | Unverified | — | SDK withdrawal approval was not captured. |
| [41 Account](design/index.html#profile) | Data | 14272 / 6207 / 6192 / 19564 / 18424 | An unnamed account shows Add a name and an avatar placeholder. |
| [42 No receiving capacity](design/index.html#blocked) | Layout | 7686 / 198 / 194 / 3071 / 3053 | Insufficient receiving capacity is simulated. No channel was opened. |
| [43 Study full](design/index.html#expired) | Layout | 8728 / 1249 / 1231 / 3985 / 3964 | Full-study notice includes a way back to available tests. |
| [44 Request clarification](design/index.html#clarify) | Combined | 997405 / 793481 / 642675 / 446264 / 399569 | Clarification is part of the review page. Check the explanation input and actions. |
| [45 Waiting for responses](design/index.html#waiting) | Layout | 133018 / 117397 / 116041 / 62316 / 59739 | The empty study includes navigation and close controls. This fixture has two places. |
| [46 Reserve failed](design/index.html#reserve) | Layout | 72803 / 55278 / 53112 / 33017 / 32416 | Simulated reserve failure after channel creation. Check action placement and guidance. |
| [47 Opening channel](design/index.html#opening) | Layout | 41844 / 24379 / 21932 / 41614 / 15616 | Simulated opening shows the pending notice. |
| [48 Lost connection](design/index.html#offline) | Combined | 1240166 / 1100569 / 972933 / 567327 / 514216 | Connection loss is shown with the current attempt and its saved input. |
| [49 Expired invoice](design/index.html#retry) | Combined | 703540 / 669387 / 575415 / 405348 / 370659 | An expired invoice appears inside review. Only the tester is offered a replacement. |
| [50 Approval cancelled](design/index.html#decline) | Combined | 680098 / 533456 / 460643 / 361501 / 324369 | Cancelled approval returns to the response with payment actions. |
| [51 Study consent](design/index.html#consent) | Layout | 137486 / 129335 / 129240 / 75173 / 71315 | Simulated receive-readiness check and consent before the attempt. |
| [52 Follow-up received](design/index.html#received) | Layout | 13676 / 6193 / 6185 / 8007 / 8231 | The reply notice distinguishes the original reward from the follow-up. |
| [53 Insufficient funds](design/index.html#insufficient) | Layout | 16293 / 8849 / 8802 / 10319 / 25778 | The shortfall notice uses the computed deficit and links to editing and balances. |
| [54 Withdrawal pending](design/index.html#confirmed) | Layout | 44909 / 26639 / 24364 / 16888 / 16832 | Withdrawal confirmation is pending in the simulated wallet. |
| [55 Confirm receipt](design/index.html#reconcile) | Combined | 183920 / 168567 / 167804 / 94601 / 89272 | The recipient confirms receipt from the earnings detail view. |
| [56 Account recovery · Responses](design/index.html#recovery) | Layout | 134713 / 119124 / 117736 / 55590 / 47706 | Account recovery shows the empty response state with navigation and owner actions. |
| [57 Account recovery · Invite](design/index.html#recoveryInvite) | Data | 252324 / 344436 / 238874 / 242960 / 226595 | Unlisted invitation uses a generated link and its actual access rules. |
| [58 Account recovery · Preview](design/index.html#recoveryPreview) | Data | 271291 / 282222 / 256146 / 197433 / 208659 | Preview uses the saved task, duration and device. |
| [59 Earnings](design/index.html#earnings) | Data | 114229 / 150614 / 106455 / 178890 / 166807 | Earnings list uses actual fixture rewards and outstanding questions. |
| [60 Study spending](design/index.html#spending) | Data | 165499 / 158064 / 157376 / 62801 / 64679 | Spending totals depend on recorded rewards in the test study. |
| [61 Manage payments](design/index.html#manage) | Data | 35844 / 28357 / 28353 / 16736 / 15582 | Management uses the simulated channel’s capacity and reserve. |
| [62 Move to wallet](design/index.html#returnFunds) | Controls | 27399 / 19908 / 19208 / 14621 / 14037 | Returning funds includes channel closure details and confirmation. |
| [63 Transfer pending](design/index.html#closing) | Layout | 97938 / 26646 / 24121 / 17238 / 17138 | Simulated closure displays a transfer-pending notice. |
| [64 Reward details](design/index.html#rewardDetail) | Combined | 117774 / 107815 / 107690 / 52351 / 49772 | Settled reward detail is also the receipt shown for 19. |
| [65 Edit display name](design/index.html#editName) | Controls | 344794 / 308832 / 317531 / 223736 / 208627 | Name editor starts empty for this fixture, with a live input and save action. |
| [66 How balances work](design/index.html#safety) | Layout | 67166 / 130943 / 59664 / 82702 / 55523 | Compare the explanations for wallet funds, payment balance and receiving. |
| [67 Funds received](design/index.html#receivedFunds) | Data | 35167 / 19622 / 17914 / 12257 / 12368 | Simulated deposit confirmation uses the updated wallet balance. |
| [68 Payments ready](design/index.html#readyFunds) | Data | 61061 / 46199 / 44630 / 27229 / 26478 | Simulated readiness shows the available payment balance. |
| [69 Reward in review](design/index.html#reviewing) | Data | 9857 / 2361 / 2366 / 4879 / 4817 | The dedicated follow-up view shows the pending amount and links back to Earnings. The fixture uses a different study name. |
| [70 Payments · New account](design/index.html#starter) | Data | 20457 / 12069 / 11803 / 14066 / 57473 | The activity list is empty. The simulated wallet has funds, so zero-balance rendering is unverified. |
| [71 First payment · In review](design/index.html#attemptReview) | Layout | 7685 / 195 / 194 / 3080 / 3064 | The pending test attempt opens its own detail with the amount, explanation and return link. |
