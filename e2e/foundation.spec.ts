import { expect, test } from "@playwright/test";
import { blockOutside, call, signIn } from "./helpers.ts";

test.beforeEach(({ context }) => blockOutside(context));

test("the page arrives as HTML, with its fonts and no sideways scrolling", async ({ page, request }) => {
  expect(await (await request.get("/")).text()).toContain("You built it.");
  await page.goto("/");
  // Next.js also adds size-matched "Fallback" faces, which load only when a real font is missing.
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((f) => !f.family.includes("Fallback")).map((f) => f.status);
  });
  expect(fonts).toEqual(["loaded", "loaded", "loaded"]);
  for (const width of [1440, 1024, 390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    if (process.env.SHOTS && test.info().project.name === "desktop") await page.screenshot({ path: `${process.env.SHOTS}/home-${width}.png`, fullPage: true });
  }
});

test("session cookies work through /api and sign-out ends them", async ({ page, context }) => {
  await page.goto("/");
  const signedIn = await signIn(page);
  expect(signedIn.status).toBe(200);
  expect(signedIn.cache).toBe("private, no-store");
  const session = (await context.cookies()).find((c) => c.name === "fl_session");
  expect(session).toMatchObject({ httpOnly: true, sameSite: "Lax", domain: "localhost", path: "/" });
  expect(await page.evaluate(() => document.cookie)).toBe("");

  await page.reload();
  await page.getByRole("link", { name: "Account" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  await context.addCookies([session!]);
  expect((await call(page, "/api/me")).data).toEqual({ user: null });
});

test("a second browser does not share the session", async ({ page, browser }) => {
  await page.goto("/");
  await signIn(page);
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await otherPage.goto("/");
  expect((await call(otherPage, "/api/me")).data).toEqual({ user: null });
  await other.close();
});

test("a slow or failed wallet download is explained and can be retried", async ({ page }) => {
  await page.goto("/");
  const button = page.getByRole("button", { name: "Sign in" });
  await expect(button).toBeEnabled();
  await page.waitForLoadState("networkidle");
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/_next/static/chunks/*.js", async (route) => { await held; await route.abort(); });
  await button.click();
  await expect(page.getByRole("button", { name: "Opening…" })).toBeDisabled();
  release();
  await expect(page.getByRole("status")).toHaveText("The wallet didn't load. Check your connection and try again.");
  await page.unroute("**/_next/static/chunks/*.js");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator('input[type="email"]')).toBeVisible();
});

test("the wallet loads only on sign-in, and its dialog works by keyboard and touch", async ({ page }) => {
  const scripts: string[] = [];
  page.on("response", (r) => { if (r.request().resourceType() === "script") scripts.push(r.url()); });
  await page.goto("/");
  const button = page.getByRole("button", { name: "Sign in" });
  await expect(button).toBeEnabled();
  await page.waitForLoadState("networkidle");
  const before = scripts.length;
  await button.click();
  const email = page.locator('input[type="email"]');
  await expect(email).toBeVisible();
  expect(scripts.length).toBeGreaterThan(before);

  await email.click();
  await expect(email).toBeFocused();
  await page.keyboard.type("tester@example.com");
  await expect(email).toHaveValue("tester@example.com");
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"], dialog')))).toBe(true);
  }
  // iOS zooms the page when a focused field's text is smaller than 16px.
  expect(await email.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
  await page.keyboard.press("Escape");
  await expect(email).toBeHidden();
  await button.click();
  await expect(email).toBeVisible();
});

test("the sample report fits every screen", async ({ page }) => {
  await page.goto("/sample");
  for (const width of [1440, 1024, 390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), String(width)).toBeLessThanOrEqual(0);
  }
});

test("message cards are centered and the same width everywhere", async ({ page }) => {
  await page.setViewportSize({ width: 1680, height: 980 });
  for (const path of ["/studies", "/earnings", "/payments", "/account", "/s/nope"]) {
    await page.goto(path);
    const card = page.locator(".card.center");
    await expect(card).toBeVisible();
    const [outer, title, text] = await Promise.all([card.boundingBox(), card.locator("h1, h2").boundingBox(), card.locator(".sub").boundingBox()]);
    const middle = (b: typeof outer) => b!.x + b!.width / 2;
    expect(outer!.width, path).toBe(700);
    for (const part of [title, text]) expect(Math.abs(middle(part) - middle(outer)), path).toBeLessThan(1.5);
  }
});

test("the header never changes size or position between pages", async ({ page }) => {
  for (const width of [1024, 1440, 1680, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const seen = new Set<string>();
    for (const path of ["/", "/sample", "/studies", "/explore", "/payments", "/account", "/nowhere"]) {
      await page.goto(path);
      seen.add(await page.evaluate(() => {
        const box = (selector: string) => { const r = document.querySelector(selector)!.getBoundingClientRect(); return [r.x, r.y, r.height].map(Math.round).join(); };
        const size = (selector: string) => getComputedStyle(document.querySelector(selector)!).fontSize;
        return [box(".top"), box(".top .brand"), size(".top .brand"), size(".top nav a"), size(".top button, .top .btn"), document.documentElement.scrollWidth - window.innerWidth].join(" | ");
      }));
    }
    expect([...seen], String(width)).toHaveLength(1);
  }
});
