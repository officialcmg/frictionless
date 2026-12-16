const { chromium } = require("playwright"),
  es = require("esbuild"),
  fs = require("fs"),
  path = require("path");
const k = process.env.KEYWAY_REPO;
const out = process.env.CAPTURE_DIR;
if (!k || !out || !path.isAbsolute(k) || !path.isAbsolute(out))
  throw Error("Set absolute KEYWAY_REPO and CAPTURE_DIR outside the project");
fs.mkdirSync(out, { recursive: true });
const project = fs.realpathSync(path.join(__dirname, ".."));
if ((fs.realpathSync(out) + "/").startsWith(project + "/"))
  throw Error("Use a capture directory outside the project");
(async () => {
  const bundle = (opts) =>
    es.buildSync({
      bundle: true,
      platform: "browser",
      format: "esm",
      target: "es2022",
      jsx: "automatic",
      write: false,
      define: {
        "process.env.NODE_ENV": '"production"',
        "process.env.KEYWAY_API_TARGET": '"production"',
      },
      ...opts,
    }).outputFiles[0].text;
  const app = bundle({ entryPoints: ["probe.tsx"] });
  const fixture = bundle({
    stdin: {
      contents:
        fs
          .readFileSync(k + "/app/dev-modals/gallery.tsx", "utf8")
          .replaceAll("Acme Pay", "Frictionless")
          .replace(
            "KeyWayBackupChangeModal,",
            "KeyWayDailyLimitModal, KeyWayBackupChangeModal,",
          )
          .replace(
            '...approval("transaction",',
            'limit:<KeyWayDailyLimitModal theme={theme} appName="Frictionless" offer={{ckb:10000000000000n}} answer={ignore}/>,...approval("transaction",',
          ) +
        '\nimport {createRoot} from "react-dom/client";createRoot(document.getElementById("root")).render(<Gallery scene={location.pathname.slice(1)} theme="light"/>)',
      resolveDir: k,
      loader: "tsx",
    },
    alias: { "@": k },
  });
  console.log(app.length, fixture.length);
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    for (let width of [1440, 390]) {
      const p = await browser.newPage({
        viewport: { width, height: width > 400 ? 980 : 844 },
        reducedMotion: "reduce",
      });
      p.on("pageerror", (e) => console.log("ERR", e.message));
      await p.route("**/*", (r) => {
        let u = new URL(r.request().url());
        if (u.hostname !== "localhost")
          return r.fulfill({
            json: {
              methodId: "test",
              challengeId: "test",
              prefixes: [],
              epoch: "",
            },
            headers: {
              "access-control-allow-origin": "http://localhost:3988",
              "access-control-allow-headers": "*",
            },
          });
        return r.fulfill({
          contentType: "text/html",
          body:
            '<!doctype html><meta name="viewport" content="width=device-width"><style>body{margin:0}*{caret-color:transparent!important;animation:none!important;transition:none!important}</style><div id="root"></div><script type=module>' +
            (u.pathname === "/npm" ? app : fixture).replaceAll(
              "</script",
              "<\\/script",
            ) +
            "</script>",
        });
      });
      async function snap(s) {
        let dialog = p.getByRole("dialog");
        await dialog.waitFor({ timeout: 4000 });
        await p.waitForTimeout(200);
        let box = await dialog.boundingBox();
        console.log(
          s,
          width,
          box.width,
          box.height,
          (await dialog.innerText()).slice(0, 60),
        );
        await dialog.screenshot({
          path: out + "/" + s + (width === 390 ? "-m" : "") + ".png",
          timeout: 3500,
        });
      }
      await p.goto("http://localhost:3988/npm");
      await p.getByText("Sign in", { exact: true }).click({ timeout: 4000 });
      await snap("login");
      await p.getByPlaceholder("you@example.com").fill("maya@example.com");
      await p.getByRole("button", { name: "Continue", exact: true }).click();
      await p.waitForTimeout(600);
      await snap("otp");
      for (let s of [
        "limit",
        "message",
        "funding",
        "code",
        "transaction-ckb",
        "close",
        "login-wrong",
      ]) {
        await p.goto("http://localhost:3988/" + s);
        if (s === "login-wrong") {
          await p.getByPlaceholder("you@example.com").fill("maya@example.com");
          await p
            .getByRole("button", { name: "Continue", exact: true })
            .click();
          await p.waitForTimeout(450);
          await p.keyboard.type("000000");
          await p.waitForTimeout(650);
        }
        await snap(s);
      }
      await p.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
