import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { blockOutside, call, signIn } from "./helpers.ts";

const LEDGER = "http://localhost:4200";
const SHOTS = process.env.SHOTS;
const ledger = async (path: string, body: object) => (await fetch(LEDGER + path, { method: "POST", body: JSON.stringify(body) })).json();
const mode = (name: string) => ledger("/mode", { mode: name });

test.describe.configure({ mode: "serial" });
test.beforeEach(() => mode("ok"));

async function person(browser: Browser, options: object): Promise<Page> {
  const context = await browser.newContext(options);
  await blockOutside(context);
  const page = await context.newPage();
  await page.goto("/");
  expect((await signIn(page)).status).toBe(200);
  return page;
}

/** A study with one accepted attempt, set up through the API. The payment itself is always done by hand below. */
async function accepted(browser: Browser) {
  const { viewport, isMobile, hasTouch, userAgent, baseURL } = test.info().project.use;
  const options = { viewport, isMobile, hasTouch, userAgent, baseURL };
  const [owner, tester] = [await person(browser, options), await person(browser, options)];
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
  await owner.goto(`/studies/${id}/responses/${attemptId}`);
  await owner.getByRole("button", { name: /^Accept/ }).click();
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
  await expect(tester.getByText("Ready to be paid")).toBeVisible();
  await openPay(owner);
  await owner.getByRole("button", { name: "Confirm payment" }).click();
  await expect(owner.getByText("Your wallet says 300 test CKB was sent.")).toBeVisible();
});

test("problems before sending leave everything unpaid and ready", async ({ browser }) => {
  const { owner, tester, sends } = await accepted(browser);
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
  await expect(owner.getByText("– CKB").first()).toBeVisible();
  await owner.getByRole("button", { name: "Show balance" }).click();
  await expect(owner.getByText("1,500 CKB")).toBeVisible();
  await expect(owner.getByText("803 CKB")).toBeVisible();
  await shot(owner, "p6-balances");
});
