// node scripts/compare-v4.mjs home http://localhost:3100/
// Compare a deterministic app fixture with the corresponding approved V4 screen.
import { chromium } from "@playwright/test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";

const sharp = createRequire(new URL("../apps/api/package.json", import.meta.url))("sharp");
const [screen, url] = process.argv.slice(2);
if (!/^[a-z0-9_-]+$/i.test(screen ?? "") || !url) throw Error("Supply a V4 screen ID and app URL");
const output = await mkdtemp(join(tmpdir(), "frictionless-v4-"));
const browser = await chromium.launch({ channel: "chrome" });
console.log("Chrome", browser.version(), output);
try {
  for (const [width, height] of [[1440, 980], [1097, 828], [1024, 980], [390, 844], [360, 844]]) {
    const capture = async (reference) => {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
      try {
        await page.route("**/api/me", route => route.fulfill({ status: 401, json: {} }));
        await page.clock.setFixedTime(new Date("2026-12-16T12:00:00Z"));
        await page.goto(reference || url === "--self-check" ? new URL("../docs/design/index.html#" + screen, import.meta.url).href : url);
        if (reference || url === "--self-check") {
          if (await page.locator("#pick").inputValue() !== screen) throw Error("Unknown V4 screen");
          // Remove only the review toolbar and its reserved space.
          await page.addStyleTag({ content: ".bar{display:none!important} #page{min-height:100vh}" });
        }
        await page.locator(".page").first().waitFor();
        await page.evaluate(async () => {
          await document.fonts.ready;
          await Promise.all([...document.images].map(img => img.decode()));
        });
        return await page.screenshot({ fullPage: true, animations: "disabled", caret: "hide",
          path: join(output, width + (reference ? "-v4.png" : "-app.png")) });
      } finally {
        await page.close();
      }
    };
    const [a, b] = await Promise.all([true, false].map(async reference =>
      sharp(await capture(reference)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })));
    const w = Math.max(a.info.width, b.info.width);
    const h = Math.max(a.info.height, b.info.height);
    const pixels = Buffer.alloc(w * h * 4);
    let changed = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const left = 4 * (y * a.info.width + x);
      const right = 4 * (y * b.info.width + x);
      if (x >= a.info.width || x >= b.info.width || y >= a.info.height || y >= b.info.height ||
          a.data.readUInt32BE(left) !== b.data.readUInt32BE(right)) {
        pixels.writeUInt32BE(0xff0055ff, 4 * (y * w + x));
        changed++;
      }
    }
    const diff = await sharp(pixels, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
    await writeFile(join(output, width + "-diff.png"), diff);
    console.log(width, changed, "different pixels", a.info.width, "×", a.info.height, "vs", b.info.width, "×", b.info.height);
    if (b.info.width > width) console.error("App exceeds viewport by", b.info.width - width, "px");
    if (changed || b.info.width > width) process.exitCode = 1;
  }
} finally {
  await browser.close();
}
