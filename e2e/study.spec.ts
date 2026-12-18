import { expect, test, type Browser, type Page } from "@playwright/test";
import { blockOutside, signIn } from "./helpers.ts";

const SHOTS = process.env.SHOTS;
const screenshot = "docs/design/assets/funding.png";

async function person(browser: Browser, options: object): Promise<Page> {
  const context = await browser.newContext(options);
  await blockOutside(context);
  const page = await context.newPage();
  await page.goto("/");
  expect((await signIn(page)).status).toBe(200);
  return page;
}

/** Every screen on the way must fit its window and have loaded its images. */
async function look(page: Page, name: string, project: string) {
  await page.waitForLoadState("networkidle");
  // A picture that is still arriving isn't broken. One that failed is, and has no size once it settles.
  await page.waitForFunction(() => [...document.images].every((i) => i.complete));
  await page.evaluate(() => document.fonts.ready);
  const result = await page.evaluate(() => ({
    sideways: document.documentElement.scrollWidth - window.innerWidth,
    broken: [...document.images].filter((i) => !i.complete || !i.naturalWidth).length,
  }));
  expect(result, name).toEqual({ sideways: expect.any(Number), broken: 0 });
  expect(result.sideways, name).toBeLessThanOrEqual(0);
  const size = page.viewportSize()!;
  if (size.width < 600) {
    // The narrowest phones we support.
    await page.setViewportSize({ width: 360, height: size.height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${name} at 360`).toBeLessThanOrEqual(0);
    // Amounts such as "300 test CKB" stay on one line.
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".between > b")].filter((b) => /^[\d,.]+ (test )?CKB$/.test(b.innerText.trim()) && b.getClientRects().length + Math.round(b.offsetHeight / parseFloat(getComputedStyle(b).lineHeight)) > 2).map((b) => b.innerText)), `${name} amounts`).toEqual([]);
    await page.setViewportSize(size);
  }
  // The logo sits on the same left edge as everywhere else, including while creating a study or taking a test.
  const edge = await page.evaluate(() => [document.querySelector(".top .brand")!.getBoundingClientRect().x, parseFloat(getComputedStyle(document.querySelector(".top")!).paddingLeft)]);
  expect(Math.abs(edge[0]! - edge[1]!), `${name} logo`).toBeLessThan(1);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${project}-${name}.png`, fullPage: true });
}

test("a researcher runs a study and two testers take part", async ({ browser }, { project }) => {
  test.setTimeout(120_000);
  const { viewport, isMobile, hasTouch, userAgent, baseURL } = project.use;
  const options = { viewport, isMobile, hasTouch, userAgent, baseURL };
  const owner = await person(browser, { ...options, permissions: ["clipboard-read", "clipboard-write"] });

  // Create
  await owner.goto("/studies");
  await look(owner, "01-empty", project.name);
  await owner.getByRole("button", { name: "Create your first study" }).click();
  await owner.getByRole("button", { name: "Choose participants" }).click();
  await expect(owner.getByText("Give your study a name.")).toBeVisible();
  await owner.getByLabel("Study name").fill("First payment");
  await owner.getByLabel("Product", { exact: true }).fill("CKB Keyway");
  await owner.getByLabel("Testnet link").fill("http://ckbkeyway.dev");
  await expect(owner.getByText("Use a public link that starts with https://")).toBeVisible();
  await owner.getByLabel("Testnet link").fill("https://ckbkeyway.dev/app");
  await owner.getByLabel("Task for participants").fill("You want to pay someone with CKB Keyway. Get your account ready to make the first payment. Stop before you sign.");
  await owner.getByLabel("What do you want to learn?").fill("Do people understand where their CKB goes?");
  await expect(owner.getByLabel("Reference image")).toBeDisabled();
  await owner.getByLabel("I’ve removed personal details").check();
  await owner.getByLabel("Reference image").setInputFiles(screenshot);
  await expect(owner.getByAltText("Your reference screenshot")).toBeVisible();
  await expect(owner.getByText("Saved", { exact: true })).toBeVisible();
  await owner.reload();
  await expect(owner.getByLabel("Study name")).toHaveValue("First payment");
  await look(owner, "02-brief", project.name);

  await owner.getByRole("button", { name: "Choose participants" }).click();
  await owner.getByLabel("Public").check();
  await owner.getByLabel("Participants").fill("2");
  await owner.getByLabel("Follow-up limit").fill("3");
  await expect(owner.getByText("Allow at most one follow-up per participant.").first()).toBeVisible();
  await owner.getByLabel("Follow-up limit").fill("1");
  await expect(owner.getByText("701 CKB")).toBeVisible();
  await look(owner, "03-audience", project.name);
  await owner.getByRole("button", { name: "Review study" }).click();
  await look(owner, "04-review", project.name);
  await owner.getByRole("button", { name: "Publish study" }).click();

  // Invite
  await expect(owner.getByRole("heading", { name: "Invite your first testers." })).toBeVisible();
  await look(owner, "05-invite", project.name);
  await owner.getByRole("button", { name: "Copy link" }).click();
  await expect(owner.getByRole("button", { name: "Copied!" })).toBeVisible();
  const link = await owner.getByLabel("Study link").inputValue();
  expect(await owner.evaluate(() => navigator.clipboard.readText())).toBe(link);

  await owner.getByRole("link", { name: "View study" }).click();
  await expect(owner.getByRole("heading", { name: "Waiting for testers" })).toBeVisible();
  await look(owner, "05b-waiting", project.name);

  // First tester gets stuck
  const maya = await person(browser, options);
  await maya.goto("/explore");
  await expect(maya.getByRole("heading", { name: "First payment" }).first()).toBeVisible();
  await look(maya, "06-explore", project.name);
  await maya.goto(link);
  await expect(maya.getByRole("button", { name: "Start test" })).toBeDisabled();
  await maya.getByLabel("I’m new to CKB Keyway.").check();
  await maya.getByLabel("I agree to share my responses").check();
  await look(maya, "07-invitation", project.name);
  await maya.getByRole("button", { name: "Start test" }).click();
  await expect(maya.getByRole("heading", { name: "What do you think happens next?" })).toBeVisible();
  await expect(maya.getByRole("link", { name: /Open ckbkeyway/ })).toHaveCount(0);
  await maya.getByLabel("What do you expect to happen?").fill("I think the 1,000 CKB will be charged as a fee.");
  await maya.reload();
  await expect(maya.getByLabel("What do you expect to happen?")).toHaveValue(/charged as a fee/);
  await look(maya, "08-predict", project.name);
  await maya.getByRole("button", { name: "Save and continue" }).click();

  const open = maya.getByRole("link", { name: "Open ckbkeyway.dev" });
  await expect(open).toHaveAttribute("target", "_blank");
  await expect(open).toHaveAttribute("rel", "noopener noreferrer");
  const pad = maya.getByRole("button", { name: /Place a pin/ });
  await maya.waitForLoadState("networkidle");
  const box = (await pad.boundingBox())!;
  await pad.click({ position: { x: box.width * 0.64, y: box.height * 0.2 } });
  await expect(maya.getByRole("button", { name: "Pin placed 64% across and 20% down the screen" })).toBeVisible();
  await maya.getByRole("button", { name: /Pin placed/ }).press("ArrowRight");
  await expect(maya.getByRole("button", { name: "Pin placed 66% across and 20% down the screen" })).toBeVisible();
  await maya.getByLabel("I got stuck").check();
  await maya.getByLabel("What happened?").fill("I stopped before confirming. I didn’t want to lose my balance.");
  await maya.getByLabel("What influenced your decision?").fill("The amount next to channel funding.");

  // A lost connection keeps everything
  await maya.route("**/api/attempts/*/submit", (route) => route.abort());
  await maya.getByRole("button", { name: "Send feedback" }).click();
  await expect(maya.getByText("We couldn't reach Frictionless.")).toBeVisible();
  await maya.unroute("**/api/attempts/*/submit");
  await maya.reload();
  await expect(maya.getByLabel("What happened?")).toHaveValue(/didn’t want to lose/);
  await look(maya, "09-describe", project.name);
  const pin = await maya.locator(".pin").boundingBox(), image = await maya.locator(".capture img").boundingBox();
  await maya.getByRole("button", { name: "Send feedback" }).click();
  await expect(maya.getByRole("heading", { name: "Feedback sent." })).toBeVisible();
  await look(maya, "10-sent", project.name);
  await maya.getByRole("link", { name: "View earnings" }).click();
  await expect(maya.getByText("Test reward · In review")).toBeVisible();
  await look(maya, "11-earnings", project.name);
  await maya.getByText("Test reward · In review").click();
  await expect(maya.getByRole("heading", { name: "In review" })).toBeVisible();
  await expect(maya.locator(".amt")).toHaveText("300 CKB");
  await maya.getByRole("link", { name: "View earnings" }).click();
  await expect(maya.getByText("Test reward · In review")).toBeVisible();

  // Second tester finishes, without a pin. The study is then full.
  const eli = await person(browser, options);
  await eli.goto(link);
  await eli.getByLabel("I’m new to CKB Keyway.").check();
  await eli.getByLabel("I agree to share my responses").check();
  await eli.getByRole("button", { name: "Start test" }).click();
  await eli.getByLabel("What do you expect to happen?").fill("It moves into a payment balance.");
  await eli.getByRole("button", { name: "Save and continue" }).click();
  await eli.getByLabel("I finished").check();
  await eli.getByLabel("What happened?").fill("I found the approval screen and stopped as requested.");
  await eli.getByLabel("What influenced your decision?").fill("The button label.");
  await eli.getByRole("button", { name: "Send feedback" }).click();
  await expect(eli.getByRole("heading", { name: "Feedback sent." })).toBeVisible();
  const late = await person(browser, options);
  await late.goto(link);
  await expect(late.getByRole("heading", { name: "This study is full." })).toBeVisible();
  await look(late, "12-full", project.name);

  // Review
  await owner.goto("/studies");
  await expect(owner.getByText("2 attempts need your review.")).toBeVisible();
  await look(owner, "13-studies", project.name);
  await owner.getByRole("link", { name: "Review attempts" }).click();
  await look(owner, "14-responses", project.name);
  await owner.getByRole("link", { name: "View attempt" }).first().click();
  await expect(owner.getByText("“I think the 1,000 CKB will be charged as a fee.”")).toBeVisible();
  await look(owner, "15-attempt", project.name);
  // The pin sits on the same part of the image for the researcher as it did for the tester.
  const seen = await owner.locator(".pin").boundingBox(), shown = await owner.locator(".capture img").boundingBox();
  expect((seen!.x - shown!.x) / shown!.width).toBeCloseTo((pin!.x - image!.x) / image!.width, 1);
  expect((seen!.y + seen!.height - shown!.y) / shown!.height).toBeCloseTo((pin!.y + pin!.height - image!.y) / image!.height, 1);
  await owner.getByRole("button", { name: /Accept · 300 test CKB/ }).click();
  await expect(owner.getByText("You owe 300 test CKB.")).toBeVisible();

  await owner.getByRole("link", { name: "All responses" }).click();
  await owner.getByRole("link", { name: "View attempt" }).nth(1).click();
  await owner.getByRole("button", { name: "Request clarification" }).click();
  await owner.getByLabel("Note to the tester").fill("Could you mark the button?");
  await look(owner, "16-clarify", project.name);
  await owner.getByRole("button", { name: "Request clarification" }).click();
  await expect(owner.getByText("Waiting for their reply")).toBeVisible();

  await eli.goto("/earnings");
  await eli.getByRole("link", { name: /Needs your reply/ }).click();
  await eli.getByLabel("Your reply").fill("The Approve button.");
  await eli.getByRole("button", { name: /Place a pin/ }).press("Enter");
  await look(eli, "17-reply", project.name);
  await eli.getByRole("button", { name: "Send reply" }).click();
  await expect(eli.getByRole("heading", { name: "Feedback sent." })).toBeVisible();

  // Findings count real, linked attempts
  await owner.goto("/studies");
  await owner.getByRole("link", { name: "View study" }).click();
  await owner.getByRole("button", { name: "Add a finding" }).click();
  await owner.getByLabel("What did they do?").fill("mistook funding for a fee.");
  await owner.getByRole("button", { name: "Save finding" }).click();
  await expect(owner.getByText("Choose at least one attempt that shows this.")).toBeVisible();
  await owner.getByLabel(/Participant 1/).check();
  await owner.getByLabel("What to try next").fill("Show the amount that stays available to spend next to the actual network fee.");
  await look(owner, "18-finding-form", project.name);
  await owner.getByRole("button", { name: "Save finding" }).click();
  await expect(owner.getByRole("heading", { name: "1 of 2 mistook funding for a fee." })).toBeVisible();
  await look(owner, "19-findings", project.name);
  await owner.getByRole("link", { name: "Payouts" }).click();
  await expect(owner.getByText("Accepted · Not paid yet")).toBeVisible();
  await look(owner, "20-payouts", project.name);

  await maya.reload();
  await expect(maya.getByText("Test reward · Accepted · Waiting for payment")).toBeVisible();

  // The account page, and a chosen name reaching the researcher
  await maya.getByRole("link", { name: "Account" }).click();
  await look(maya, "21-account", project.name);
  await maya.getByRole("button", { name: "Add a name" }).click();
  await maya.getByLabel("How you appear in studies").fill("Maya");
  await maya.getByRole("button", { name: "Save changes" }).click();
  await expect(maya.getByRole("button", { name: "Maya" })).toBeVisible();
  await expect(maya.getByRole("link", { name: "Account" })).toHaveText("M");
  await owner.goto("/studies");
  await owner.getByRole("link", { name: "View study" }).click();
  await owner.getByRole("link", { name: "Responses" }).click();
  await expect(owner.getByRole("heading", { name: "Maya" })).toBeVisible();
  await expect(owner.getByRole("heading", { name: "Participant 2" })).toBeVisible();
  await owner.getByRole("link", { name: "Payments" }).click();
  await look(owner, "22-payments", project.name);
  await owner.getByRole("link", { name: "Study spending" }).click();
  await expect(owner.getByText("0 paid · 2 awaiting approval")).toBeVisible();
  await look(owner, "23-spending", project.name);
  await owner.getByRole("link", { name: "How balances work" }).click();
  await expect(owner.getByRole("heading", { name: "How balances work" })).toBeVisible();
  await owner.getByText("Who operates the payment service?", { exact: true }).click();
  const provider = owner.getByRole("link", { name: "CKB Keyway", exact: true });
  await expect(provider).toBeVisible();
  await expect(provider).toHaveAttribute("href", "https://ckbkeyway.dev");
  await look(owner, "24-how", project.name);
  await maya.getByRole("button", { name: "Sign out" }).click();
  await expect(maya.getByRole("heading", { name: "You built it." })).toBeVisible();
});

test("signed-out visitors can read an invitation but not private pages", async ({ page, context }) => {
  await blockOutside(context);
  for (const path of ["/studies", "/earnings"]) {
    await page.goto(path);
    await expect(page.getByRole("button", { name: "Continue with email" })).toBeVisible();
  }
  await page.goto("/s/not-a-real-link");
  await expect(page.getByText("This link isn't active.")).toBeVisible();
});

test("review wraps long links while invitation and owner preview keep reward units together", async ({ browser }, { project }) => {
  const { baseURL, isMobile, hasTouch, userAgent } = project.use;
  const width = isMobile ? 360 : 390;
  const options = { baseURL, isMobile, hasTouch, userAgent, viewport: { width, height: 844 } };
  const owner = await person(browser, options);
  const link = "https://example.com/" + "long-product-link".repeat(12);
  await owner.goto("/studies");
  await owner.getByRole("button", { name: "Create your first study" }).click();
  await owner.getByLabel("Study name").fill("Account recovery");
  await owner.getByLabel("Product", { exact: true }).fill("CKB Keyway");
  await owner.getByLabel("Testnet link").fill(link);
  await owner.getByLabel("Task for participants").fill("Find out how to recover your account.");
  await owner.getByLabel("I’ve removed personal details").check();
  await owner.getByLabel("Reference image").setInputFiles(screenshot);
  await expect(owner.getByAltText("Your reference screenshot")).toBeVisible();
  await owner.getByRole("button", { name: "Choose participants" }).click();
  await owner.getByRole("button", { name: "Review study" }).click();

  const lines = async (page: Page, text: string) => {
    const value = page.getByText(text, { exact: true });
    await expect(value).toBeVisible();
    return value.evaluate(async element => {
      await document.fonts.ready;
      const row = element.closest(".between")!.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(element);
      // React may split one amount into several adjacent text nodes.
      const rects = Array.from(range.getClientRects());
      return {
        count: new Set(rects.map(r => r.top)).size,
        fits: rects.every(r => r.left >= row.left - 1 && r.right <= row.right + 1)
          && document.documentElement.scrollWidth <= window.innerWidth,
      };
    });
  };
  const product = await lines(owner, link);
  expect(product.fits).toBe(true);
  expect(product.count).toBeGreaterThan(1);
  await owner.getByRole("button", { name: "Publish study" }).click();
  const invite = await owner.getByLabel("Study link").inputValue();
  await owner.getByRole("link", { name: "Preview invitation" }).click();
  await expect(owner.getByText("Study preview", { exact: true })).toBeVisible();
  const tester = await person(browser, options);
  await tester.goto(invite);
  await expect(tester.getByRole("button", { name: "Start test" })).toBeVisible();
  for (const page of [owner, tester]) {
    for (const amount of ["300 test CKB", "100 test CKB"]) {
      expect(await lines(page, amount), amount + " at " + width).toEqual({ count: 1, fits: true });
    }
  }
});
