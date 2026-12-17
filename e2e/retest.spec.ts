import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { blockOutside, call, signIn } from "./helpers.ts";

test("compare a finding across two studies without assuming an untagged issue disappeared", async ({ page, context }) => {
  await blockOutside(context);
  const study = { product: "CKB Keyway", status: "closed", submitted: 5, updatedAt: "2026-12-16T00:00:00Z" };
  const studies = [
    { ...study, id: "original", name: "Channel funding shown first" },
    { ...study, id: "new", name: "Spendable balance shown separately" },
    { ...study, id: "other", name: "Unrelated", product: "Other" },
    { ...study, id: "empty", name: "No responses", submitted: 0 },
  ];
  const report = (count: number) => ({
    submitted: 5, findings: [{ id: "fee", title: "Mistook funding for a fee", attempts: Array.from({ length: count }, (_, i) => ({ id: String(i) })) }],
  });
  await page.route("**/api/me", route => route.fulfill({ json: { user: { id: "owner", name: "Chris M", payments: false, setup: false } } }));
  await page.route("**/api/studies", route => route.fulfill({ json: studies }));
  await page.route("**/api/studies/original/report", route => route.fulfill({ json: report(3) }));
  await page.route("**/api/studies/original/retest", route => route.fulfill({ json: { id: "new", reason: null } }));
  await page.route("**/api/studies/new/report", route => route.fulfill({ json: report(1) }));
  await page.goto("/studies/original/retest?finding=fee");
  await expect(page.getByRole("heading", { name: "Spendable balance shown separately" })).toBeVisible();
  await expect(page.getByText("Unrelated")).toHaveCount(0);
  const compare = page.getByRole("button", { name: "Compare results" });
  await expect(compare).toBeDisabled();
  await page.getByLabel("Which finding").selectOption("fee");
  await compare.click();
  await expect(page.getByText("3 of 5")).toBeVisible();
  await expect(page.getByText("1 of 5")).toBeVisible();
  await expect(page.getByText(/2 fewer participants/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to report" })).toHaveAttribute("href", "/studies/original");
  await page.getByRole("button", { name: "Change comparison" }).click();
  await page.getByLabel("Which finding").selectOption("none");
  await compare.click();
  await expect(page.getByText("0 of 5")).toBeVisible();
});

test("a linked retest compares unequal cohorts and requires confirmation for zero", async ({ page, context, browser, baseURL }) => {
  await blockOutside(context);
  await page.goto("/");
  expect((await signIn(page)).status).toBe(200);
  const headers = { origin: new URL(page.url()).origin };
  const publish = async (id: string, image: string) => {
    const path = "/api/studies/" + id;
    const { draft, revision } = (await call(page, path)).data;
    const upload = await page.request.post(path + "/image", {
      headers: { ...headers, "content-type": "image/png" }, data: await readFile(image),
    });
    expect(upload.status()).toBe(201);
    const saved = await page.request.put(path + "/draft", { headers, data: {
      draft: { ...draft, name: draft.name || "First payment", product: "CKB Keyway", task: "Prepare a payment.", imageId: (await upload.json()).imageId },
      revision,
    } });
    expect(saved.ok()).toBeTruthy();
    expect((await call(page, path + "/publish", { revision: (await saved.json()).revision })).status).toBe(200);
    return (await call(page, path)).data.invitePath as string;
  };
  const submit = async (invite: string, explanation: string) => {
    const tester = await browser.newContext({ baseURL });
    try {
      await blockOutside(tester);
      const tab = await tester.newPage();
      await tab.goto("/");
      expect((await signIn(tab)).status).toBe(200);
      const claim = await call(tab, "/api" + invite + "/claim", { newToProduct: true, agree: true });
      expect(claim.status).toBe(200);
      const id = claim.data.attemptId;
      const path = "/api/attempts/" + id;
      const prediction = await tab.request.put(path + "/prediction", { headers, data: { prediction: "I expect a confirmation." } });
      expect(prediction.ok()).toBeTruthy();
      expect((await call(tab, path + "/submit", { outcome: "finished", pin: null, pinDescription: "The funding amount", explanation })).status).toBe(200);
      return id;
    } finally { await tester.close(); }
  };

  const id = (await call(page, "/api/studies", {})).data.id;
  const invite = await publish(id, "docs/design/assets/funding.png");
  const first = await submit(invite, "I thought the funding amount was the fee.");
  await submit(invite, "I understood the balance.");
  const source = "/api/studies/" + id;
  expect((await call(page, source + "/findings", { title: "Mistook funding for a fee", suggestion: "Separate the fee from the balance.", attemptIds: [first] })).status).toBe(201);
  expect((await call(page, source + "/close", {})).status).toBe(200);
  await page.goto("/studies/" + id);
  await page.getByRole("link", { name: "Compare retest" }).click();
  await expect(page.getByRole("button", { name: "Create retest" })).toBeVisible();
  const comparison = page.url();
  await page.getByRole("button", { name: "Create retest" }).click();
  await expect(page.getByLabel("Study name")).toHaveValue("First payment · Retest");
  const revision = (await call(page, source + "/retest")).data.id;
  expect(revision).not.toBe(id);
  const next = await publish(revision, "docs/design/assets/funding-m.png");
  await submit(next, "I could see the separate amounts.");
  await page.goto(comparison);
  const compare = page.getByRole("button", { name: "Compare results" });
  await expect(compare).toBeDisabled();
  await page.getByLabel("Which finding").selectOption({ label: "I checked every response and nobody raised it" });
  await compare.click();
  await expect(page.getByText("1 of 2", { exact: true })).toBeVisible();
  await expect(page.getByText("0 of 1", { exact: true })).toBeVisible();
  await expect(page.getByText(/The groups are different sizes/)).toBeVisible();
  await expect(page.getByText(/fewer participants|more participants/)).toHaveCount(0);
});
