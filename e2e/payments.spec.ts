import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { blockOutside, call, signIn } from "./helpers.ts";

const LEDGER = "http://localhost:4200";
const SHOTS = process.env.SHOTS;
const ledger = async (path: string, body: object) => (await fetch(LEDGER + path, { method: "POST", body: JSON.stringify(body) })).json();
const mode = (name: string) => ledger("/mode", { mode: name });

// Stands in for our grant sender and payment node, using the same routes they use.
const internal = async (path: string, body: object = {}) =>
  (await fetch(`http://localhost:4101/internal${path}`, { method: "POST", headers: { authorization: `Bearer ${"e2e-only-".repeat(5)}`, "content-type": "application/json" }, body: JSON.stringify(body) })).json();

const hash = () => `0x${crypto.randomUUID().replaceAll("-", "").repeat(2)}`;
async function sendGrants() {
  for (let { grant } = await internal("/grants/lease"); grant; { grant } = await internal("/grants/lease")) {
    const txHash = hash();
    await internal(`/grants/${grant.id}/signed`, { txHash, rawTx: "{}" });
    await internal(`/grants/${grant.id}/confirmed`, { txHash });
  }
}
/** Someone who already has the one account we provide. */
async function alreadySetUp(page: Page) {
  const node = `0x02${hash().slice(2)}`, temporaryId = hash();
  await call(page, "/api/me/setup", { kind: "receive", node });
  await sendGrants();
  await internal("/channels/check", { node, temporaryId, fundingAmount: "10000000000" });
  await internal("/channels/funded", { node, temporaryId });
  expect((await call(page, "/api/me/setup")).data.receive.state).toBe("opened");
}

test.describe.configure({ mode: "serial" });
test.beforeEach(() => mode("ok"));

async function person(browser: Browser, options: object, quiet = false): Promise<Page> {
  const context = await browser.newContext(options);
  await blockOutside(context);
  if (!quiet) await context.addInitScript(() => localStorage.setItem("test-quiet", "off"));
  const page = await context.newPage();
  await page.goto("/");
  expect((await signIn(page)).status).toBe(200);
  return page;
}

/** A study with one accepted attempt, set up through the API. The payment itself is always done by hand below. */
async function accepted(browser: Browser, quiet = false) {
  const { viewport, isMobile, hasTouch, userAgent, baseURL } = test.info().project.use;
  const options = { viewport, isMobile, hasTouch, userAgent, baseURL };
  const [owner, tester] = [await person(browser, options, quiet), await person(browser, options, quiet)];
  const image = (await readFile("docs/design/assets/funding.png")).toString("base64");
  const { id, attemptPath } = await owner.evaluate(async (image) => {
    const send = async (method: string, path: string, body?: object) => (await fetch(`/api${path}`, { method, headers: { "content-type": "application/json" }, ...(method !== "GET" && { body: JSON.stringify(body ?? {}) }) })).json();
    const { id } = await send("POST", "/studies");
    const bytes = Uint8Array.from(atob(image), (c) => c.charCodeAt(0));
    const { imageId } = await (await fetch(`/api/studies/${id}/image`, { method: "POST", headers: { "content-type": "image/png" }, body: bytes })).json();
    const { draft } = await send("GET", `/studies/${id}`);
    await send("PUT", `/studies/${id}/draft`, { draft: { ...draft, name: "First payment", product: "CKB Keyway", task: "Try to pay.", imageId }, revision: 0 });
    await send("POST", `/studies/${id}/publish`, { revision: 1 });
    return { id, attemptPath: (await send("GET", `/studies/${id}`)).invitePath };
  }, image);
  const { attemptId } = (await call(tester, `/api${attemptPath}/claim`, { newToProduct: true, agree: true })).data;
  await tester.evaluate((id) => fetch(`/api/attempts/${id}/prediction`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ prediction: "I think the 1,000 CKB will be charged as a fee." }) }), attemptId);
  await call(tester, `/api/attempts/${attemptId}/submit`, { outcome: "stopped", explanation: "I stopped before confirming.", pin: { x: 0.64, y: 0.2 }, pinDescription: "The amount next to channel funding." });
  if (quiet) {
    await tester.goto(`/attempts/${attemptId}`);
    await expect(tester.getByText("You’re all done.")).toBeVisible();
    await shot(tester, "q1-done");
  }
  await owner.goto(`/studies/${id}/responses/${attemptId}`);
  await owner.getByRole("button", { name: /^Accept/ }).click();
  if (quiet) return { owner, tester, studyId: id as string, sends: async () => 0 };
  await expect(owner.getByText("Waiting for Participant 1")).toBeVisible();
  const rewardId = (await call(owner, `/api/studies/${id}/responses/${attemptId}`)).data.rewardId as string;
  await tester.goto("/earnings");
  await tester.getByRole("link", { name: /Get ready to be paid/ }).click();
  return { owner, tester, studyId: id as string, sends: async () => (await ledger("/sends", { paymentHash: (await call(owner, `/api/rewards/${rewardId}`)).data.paymentHash })).count as number };
}
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png` }); };
const ready = async (tester: Page) => { await tester.getByRole("button", { name: "Get ready to be paid" }).click(); await expect(tester.getByText("Ready to be paid")).toBeVisible(); };
const openPay = async (owner: Page) => { await owner.reload(); await owner.getByRole("button", { name: "Pay 300 test CKB" }).click(); };

test("paying a reward, from getting ready to confirmed", async ({ browser }) => {
  const { owner, tester, studyId, sends } = await accepted(browser);
  await shot(tester, "p1-get-ready");
  await ready(tester);
  await openPay(owner);
  const dialog = owner.getByRole("dialog", { name: "Pay Participant 1?" });
  for (const text of ["300 test CKB", "0.03 CKB", "0.3 CKB", "300.3 CKB"]) await expect(dialog.getByText(text, { exact: true })).toBeVisible();
  await shot(owner, "p2-confirm");

  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(owner.getByText("Cancelled. No payment was sent.")).toBeVisible();
  expect(await sends()).toBe(0);
  await owner.getByRole("button", { name: "Pay 300 test CKB" }).click();
  await expect(dialog).toBeVisible();
  await owner.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(owner.getByText("Cancelled. No payment was sent.")).toBeVisible();

  await owner.getByRole("button", { name: "Pay 300 test CKB" }).click();
  await dialog.getByRole("button", { name: "Confirm payment" }).dblclick();
  await expect(owner.getByText("Your wallet says 300 test CKB was sent.")).toBeVisible();
  expect(await sends()).toBe(1);
  await shot(owner, "p3-sent");
  await tester.reload();
  await tester.getByRole("button", { name: "Check my balance" }).click();
  await expect(tester.getByText("It’s in your payment balance.")).toBeVisible();
  await shot(tester, "p4-received");
  await owner.reload();
  await expect(owner.getByText("Participant 1 received 300 test CKB.")).toBeVisible();
  await owner.goto(`/studies/${studyId}/payouts`);
  await expect(owner.getByText("300 test CKB · Paid")).toBeVisible();
});

test("after sending feedback, the tester never has to do anything else", async ({ browser }) => {
  const { owner, tester } = await accepted(browser, true);
  await tester.goto("about:blank");
  await owner.getByRole("button", { name: "Pay 300 test CKB" }).click();
  await owner.getByRole("button", { name: "Confirm payment" }).click();
  await expect(owner.getByText("Your wallet says 300 test CKB was sent.")).toBeVisible();
  // Our payment node confirms it. The tester's browser isn't even open on the app.
  const { hashes } = await internal("/payments/pending");
  expect(await internal("/payments/settled", { paymentHash: hashes[0] })).toEqual({ ok: true });
  await expect(owner.getByText("Participant 1 received 300 test CKB.")).toBeVisible({ timeout: 10_000 });
  await tester.goto("/earnings");
  await expect(tester.getByText("+300 CKB")).toBeVisible();
});

test("two tabs can't both pay", async ({ browser }) => {
  const { owner, tester, sends } = await accepted(browser);
  await ready(tester);
  const second = await owner.context().newPage();
  await second.goto(owner.url());
  await owner.reload();
  for (const tab of [owner, second]) {
    await tab.getByRole("button", { name: "Pay 300 test CKB" }).click();
    await expect(tab.getByRole("dialog")).toBeVisible();
  }
  await Promise.all([owner, second].map((tab) => tab.getByRole("button", { name: "Confirm payment" }).click()));
  const count = async (text: string) => await owner.getByText(text).count() + await second.getByText(text).count();
  await expect.poll(() => count("This payment has already started.")).toBe(1);
  await expect.poll(() => count("Your wallet says 300 test CKB was sent.")).toBeGreaterThanOrEqual(1);
  expect(await sends()).toBe(1);
});

test("a lost reply is looked up, never paid again", async ({ browser }) => {
  const { owner, tester, sends } = await accepted(browser);
  await ready(tester);
  await mode("lost");
  await openPay(owner);
  await owner.getByRole("button", { name: "Confirm payment" }).click();
  await expect(owner.getByText("Your wallet says 300 test CKB was sent.")).toBeVisible();
  expect(await sends()).toBe(1);
});

test("a stuck payment survives a reload and can be safely replaced", async ({ browser }) => {
  const { owner, tester, sends } = await accepted(browser);
  await ready(tester);
  await mode("stuck");
  await openPay(owner);
  await owner.getByRole("button", { name: "Confirm payment" }).click();
  await expect(owner.getByText("Don’t pay again.")).toBeVisible();
  await owner.reload();
  await expect(owner.getByText("Don’t pay again.")).toBeVisible();
  await expect(owner.getByRole("button", { name: /^Pay/ })).toHaveCount(0);
  await shot(owner, "p5-checking");
  expect(await sends()).toBe(1);
  await tester.reload();
  await tester.getByRole("button", { name: "Check my balance" }).click();
  await expect(tester.getByText("It hasn't arrived yet.")).toBeVisible();
  await mode("ok");
  await tester.getByRole("button", { name: "It never arrived" }).click();
  await expect(tester.getByText("We’ve told the researcher it never arrived.")).toBeVisible();
  // The tester's word isn't enough. The researcher's wallet has to agree that it never left.
  await expect(owner.getByText("Participant 1 says it never arrived.")).toBeVisible();
  await owner.getByRole("button", { name: "Check status" }).click();
  await expect(owner.getByText("no CKB left your balance")).toBeVisible();
  await tester.reload();
  await tester.getByRole("button", { name: "Get ready to be paid" }).click();
  await expect(tester.getByText("Ready to be paid")).toBeVisible();
  await openPay(owner);
  await owner.getByRole("button", { name: "Confirm payment" }).click();
  await expect(owner.getByText("Your wallet says 300 test CKB was sent.")).toBeVisible();
});

test("problems before sending leave everything unpaid and ready", async ({ browser }) => {
  const { owner, tester, sends } = await accepted(browser);
  await alreadySetUp(tester);
  await mode("noroom");
  await tester.getByRole("button", { name: "Get ready to be paid" }).click();
  await expect(tester.getByText("Your account isn't ready to receive this reward yet.")).toBeVisible();
  await mode("ok");
  await ready(tester);
  await owner.reload();
  for (const [name, message] of [["noroute", "No payment route was found."], ["dear", "The amount or fee changed, so nothing was sent."], ["mismatch", "doesn't match the reward, so nothing was sent."]] as const) {
    await mode(name);
    await owner.getByRole("button", { name: "Pay 300 test CKB" }).click();
    await expect(owner.getByText(message)).toBeVisible();
  }
  expect(await sends()).toBe(0);
  await mode("fails");
  await owner.getByRole("button", { name: "Pay 300 test CKB" }).click();
  await owner.getByRole("button", { name: "Confirm payment" }).click();
  await expect(owner.getByText("The payment didn't go through, and no CKB left your balance.")).toBeVisible();
  await expect(owner.getByText("Waiting for Participant 1")).toBeVisible();
});

test("balances come from the person's own wallet, only when asked", async ({ browser }) => {
  const { owner } = await accepted(browser);
  await owner.goto("/payments");
  await expect(owner.getByText("Not shown yet").first()).toBeVisible();
  await owner.getByRole("button", { name: "Show balance" }).click();
  await expect(owner.getByText("1,500 CKB")).toBeVisible();
  await expect(owner.getByText("803 CKB")).toBeVisible();
  await shot(owner, "p6-balances");
});

test("a paid follow-up, from question to reward, then a shared report", async ({ browser }) => {
  const { owner, tester, studyId } = await accepted(browser);
  await ready(tester);
  await openPay(owner);
  await owner.getByRole("button", { name: "Confirm payment" }).click();
  await expect(owner.getByText("Your wallet says 300 test CKB was sent.")).toBeVisible();
  await expect(owner.getByRole("link", { name: "Ask a paid follow-up" })).toHaveCount(0);
  await tester.reload();
  await tester.getByRole("button", { name: "Check my balance" }).click();
  await expect(tester.getByText("It’s in your payment balance.")).toBeVisible();
  await owner.reload();
  await owner.getByRole("link", { name: "Ask a paid follow-up" }).click();
  await owner.getByLabel("Question").fill("Which words made it sound like a fee?");
  await shot(owner, "f1-ask");
  await owner.getByRole("button", { name: "Send question" }).click();
  await expect(owner.getByText("Waiting for their reply")).toBeVisible();

  await tester.goto("/earnings");
  await shot(tester, "f2-question-in-earnings");
  await tester.getByRole("link", { name: /one more question/ }).click();
  await tester.getByLabel("Your reply").fill("“Channel funding” sounded like an activation charge.");
  await shot(tester, "f3-answer");
  await tester.getByRole("button", { name: "Send reply" }).click();
  await expect(tester.getByRole("heading", { name: "Thanks for explaining." })).toBeVisible();
  await shot(tester, "f4-thanks");
  const replyUrl = tester.url();
  await tester.goto("/earnings");
  await tester.getByText("Follow-up · In review").click();
  await expect(tester.getByRole("heading", { name: "In review" })).toBeVisible();
  await expect(tester.locator(".amt")).toHaveText("100 CKB");
  await tester.getByRole("link", { name: "View earnings" }).click();
  await expect(tester.getByText("Follow-up · In review")).toBeVisible();
  await tester.goto(replyUrl);
  await owner.reload();
  await owner.getByRole("button", { name: "Accept reply · 100 test CKB" }).click();
  await expect(owner.getByText("Waiting for Participant 1")).toBeVisible();
  await tester.reload();
  await ready(tester);
  await owner.reload();
  await owner.getByRole("button", { name: "Pay 100 test CKB" }).click();
  await owner.getByRole("button", { name: "Confirm payment" }).click();
  await expect(owner.getByText("Your wallet says 100 test CKB was sent.")).toBeVisible();
  await shot(owner, "f5-both");
  await tester.getByRole("button", { name: "Check my balance" }).click();
  await expect(tester.getByText("It’s in your payment balance.")).toBeVisible();
  // Every total counts the follow-up as well as the first reward.
  await owner.goto("/payments/spending");
  await expect(owner.getByText("400 CKB", { exact: true }).first()).toBeVisible();
  await expect(owner.getByText("2 paid · 0 awaiting approval")).toBeVisible();
  await owner.goto(`/studies/${studyId}/payouts`);
  await expect(owner.getByText("400 test CKB", { exact: true })).toBeVisible();
  await expect(owner.getByText("Follow-up · 100 test CKB · Paid")).toBeVisible();

  await owner.goto(`/studies/${studyId}`);
  await owner.getByRole("button", { name: "Add a finding" }).click();
  await owner.getByLabel("What did they do?").fill("mistook funding for a fee.");
  await owner.getByLabel(/Participant 1/).check();
  await owner.getByLabel("What to try next").fill("Show what stays spendable.");
  await owner.getByRole("button", { name: "Save finding" }).click();
  await owner.getByRole("button", { name: "Share report" }).click();
  await owner.getByRole("button", { name: "Create a link" }).click();
  await shot(owner, "f6-share");
  const link = await owner.getByLabel("Report link").inputValue();
  const visitor = await (await browser.newContext(test.info().project.use)).newPage();
  await visitor.goto(link);
  await expect(visitor.getByRole("heading", { name: "1 of 1 mistook funding for a fee." })).toBeVisible();
  expect(await visitor.content()).not.toContain("charged as a fee");
  await shot(visitor, "f7-public-report");
  await owner.getByRole("button", { name: "Turn off link" }).click();
  await expect(owner.getByRole("button", { name: "Create a link" })).toBeVisible();
  await visitor.reload();
  await expect(visitor.getByText("This report isn’t shared.")).toBeVisible();
});

test("adding, withdrawing, setting up and moving funds", async ({ browser }) => {
  const { owner } = await accepted(browser);
  const open = async (path: string) => { await owner.goto(path); await owner.getByRole("button", { name: "Open wallet" }).click(); };
  await open("/payments/add");
  const qr = owner.getByRole("img", { name: "QR code of your wallet address" });
  const box = (await qr.boundingBox())!;
  expect([Math.round(box.width), Math.round(box.height)]).toEqual([190, 190]);
  await expect(owner.getByRole("textbox", { name: "Wallet address" })).toHaveValue(/^ckt1/);
  await owner.getByRole("button", { name: "Check deposit" }).click();
  await expect(owner.getByText("Nothing new has arrived yet.")).toBeVisible();
  await shot(owner, "w1-add");

  await open("/payments/withdraw");
  const review = owner.getByRole("button", { name: "Review withdrawal" });
  await expect(review).toBeDisabled();
  await owner.getByLabel("Recipient address").fill("ckb1qrealmoney");
  for (const [amount, message] of [["abc", "Enter an amount"], ["1.123456789", "Enter an amount"], ["1500.00000001", "more than your wallet holds"]] as const) {
    await owner.getByLabel("Amount in CKB").fill(amount);
    await expect(owner.getByText(message)).toBeVisible();
    await expect(review).toBeDisabled();
  }
  await owner.getByLabel("Amount in CKB").fill("250.5");
  await review.click();
  await expect(owner.getByText("That isn't a testnet CKB address.")).toBeVisible();
  await owner.getByLabel("Recipient address").fill("ckt1qexample");
  await shot(owner, "w2-withdraw");
  await review.click();
  await expect(owner.getByText("Your withdrawal of 250.5 CKB is on the network.")).toBeVisible();

  await open("/payments/setup");
  await owner.getByLabel("For paying testers").fill("100");
  await expect(owner.getByText("Enter more than 100 CKB.")).toBeVisible();
  await owner.getByLabel("For paying testers").fill("1450");
  await expect(owner.getByText("Leave room in your wallet")).toBeVisible();
  await owner.getByLabel("For paying testers").fill("1000");
  await shot(owner, "w3-setup");
  await owner.getByRole("button", { name: "Review transfer" }).click();
  await expect(owner.getByRole("heading", { name: "Preparing payments" })).toBeVisible();
  await shot(owner, "w4-opening");
  await owner.waitForTimeout(1600);
  await owner.getByRole("button", { name: "Check status" }).click();
  await expect(owner.getByRole("heading", { name: "Payments ready" })).toBeVisible();

  await open("/payments/manage");
  await shot(owner, "w5-manage");
  await expect(owner.getByText("Available to pay testers")).toBeVisible();
});

test("a tester without room to receive is stopped before doing any work", async ({ browser }) => {
  const { owner, studyId } = await accepted(browser);
  const link = (await call(owner, `/api/studies/${studyId}`)).data.invitePath as string;
  const { viewport, isMobile, hasTouch, userAgent, baseURL } = test.info().project.use;
  const start = async (setUp = false) => {
    const page = await person(browser, { viewport, isMobile, hasTouch, userAgent, baseURL });
    if (setUp) await alreadySetUp(page);
    await page.goto(link);
    await page.getByLabel("I’m new to").check();
    await page.getByLabel("I agree to share").check();
    await page.getByRole("button", { name: "Start test" }).click();
    return page;
  };
  const able = await start();
  await expect(able.getByRole("heading", { name: "What do you think happens next?" })).toBeVisible();
  await mode("noroom");
  const blocked = await start(true);
  await expect(blocked.getByRole("heading", { name: "We can’t deliver your reward yet." })).toBeVisible();
  await shot(blocked, "r2-blocked");
  expect((await call(blocked, `/api${link}`)).data.attempt).toBeNull();
});

test("an expired unsent invoice cannot be paid and only the tester can renew it", async ({ browser }) => {
  const { owner, tester } = await accepted(browser);
  await ready(tester);
  for (const page of [owner, tester]) {
    await page.route("**/api/rewards/*", async route => {
      const response = await route.fetch();
      const data = await response.json();
      expect(data.paymentHash).toBeTruthy();
      await route.fulfill({ response, json: { ...data, state: "needs_invoice", invoice: null } });
    });
    await page.reload();
    await expect(page.getByText("Invoice expired")).toBeVisible();
    await expect(page.getByRole("button", { name: "Pay 300 test CKB" })).toHaveCount(0);
  }
  await expect(owner.getByRole("button", { name: "Check for a new invoice" })).toBeVisible();
  await expect(owner.getByRole("button", { name: "Create new invoice" })).toHaveCount(0);
  await tester.unroute("**/api/rewards/*");
  await tester.getByRole("button", { name: "Create new invoice" }).click();
  await expect(tester.getByText("Ready to be paid")).toBeVisible();
});

test("a short payment balance keeps the study in drafts", async ({ browser }) => {
  const { viewport, isMobile, hasTouch, userAgent, baseURL } = test.info().project.use;
  const owner = await person(browser, { viewport, isMobile, hasTouch, userAgent, baseURL });
  await owner.goto("/studies");
  await owner.getByRole("button", { name: "Create your first study" }).click();
  await owner.getByLabel("Study name").fill("First payment");
  await owner.getByLabel("Product", { exact: true }).fill("CKB Keyway");
  await owner.getByLabel("Task for participants").fill("Prepare a payment and stop before signing.");
  await owner.getByLabel("I’ve removed personal details").check();
  await owner.getByLabel("Reference image").setInputFiles("docs/design/assets/funding.png");
  await expect(owner.getByAltText("Your reference screenshot")).toBeVisible();
  await owner.getByRole("button", { name: "Choose participants" }).click();
  await owner.getByRole("button", { name: "Review study" }).click();
  await owner.getByRole("button", { name: "Publish study" }).click();
  await expect(owner.getByRole("heading", { name: "You need more payment capacity." })).toBeVisible();
  expect((await call(owner, "/api/studies")).data[0].status).toBe("draft");
  await owner.getByRole("link", { name: "Edit study" }).click();
  await expect(owner.getByLabel("Participants")).toHaveValue("5");
  let reads = 0;
  owner.on("request", request => {
    if (request.method() === "POST" && request.url() === LEDGER + "/room") reads++;
  });
  await owner.getByLabel("Participants").fill("2");
  await owner.getByRole("button", { name: "Check my payment balance" }).click();
  await expect(owner.getByText("Budget covered")).toBeVisible();
  await owner.getByRole("button", { name: "Review study" }).click();
  await expect(owner.getByText("Available before launch")).toBeVisible();
  await owner.getByRole("button", { name: "Publish study" }).click();
  await expect(owner.getByRole("heading", { name: "Invite your first testers." })).toBeVisible();
  expect(reads).toBe(1);
});

test("a request the researcher can't reach can be replaced by the tester", async ({ browser }) => {
  const { owner, tester, sends } = await accepted(browser);
  await mode("nohint");
  await ready(tester);
  await mode("ok");
  await openPay(owner);
  await expect(owner.getByText("No payment route was found.")).toBeVisible();
  expect(await sends()).toBe(0);
  await tester.getByRole("button", { name: "Make a new request" }).click();
  await expect(tester.getByRole("button", { name: "Make a new request" })).toBeEnabled();
  await openPay(owner);
  await owner.getByRole("button", { name: "Confirm payment" }).click();
  await expect(owner.getByText("Your wallet says 300 test CKB was sent.")).toBeVisible();
  expect(await sends()).toBe(1);
});

test("a brand new tester clicks Start test once and lands in the test", async ({ browser }) => {
  const { owner, studyId } = await accepted(browser);
  const link = (await call(owner, `/api/studies/${studyId}`)).data.invitePath as string;
  const { viewport, isMobile, hasTouch, userAgent, baseURL } = test.info().project.use;
  await mode("new");
  const page = await person(browser, { viewport, isMobile, hasTouch, userAgent, baseURL });

  await page.goto(link);
  await page.getByLabel("I’m new to").check();
  await page.getByLabel("I agree to share").check();
  await page.getByRole("button", { name: "Start test" }).click();
  await expect(page.getByRole("heading", { name: "Adding test CKB to your account." })).toBeVisible();
  await shot(page, "n1-funding");
  await sendGrants();
  // Nothing else to click in our app. The wallet asks for its own approval here.
  await expect(page.getByRole("heading", { name: "Approve it in your wallet." })).toBeVisible();
  await shot(page, "n2-approve");
  await expect(page.getByRole("heading", { name: "Approved. Almost there." })).toBeVisible();
  await shot(page, "n3-almost");
  await expect(page.getByRole("heading", { name: "What do you think happens next?" })).toBeVisible({ timeout: 20_000 });
  expect((await call(page, "/api/me/setup")).data.receive).toEqual({ state: "opened", retryAt: null });
});
