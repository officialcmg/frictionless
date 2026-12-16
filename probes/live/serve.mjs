import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { buildSync } from "esbuild";
import { ccc } from "@ckb-ccc/core";
const html = readFileSync("index.html");
const client = buildSync({
  entryPoints: ["live.tsx"],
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
}).outputFiles[0].contents;
const host = "localhost:5173",
  origin = "http://" + host,
  challenges = new Map();
createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  function end(code, data, type = "text/plain") {
    res.writeHead(code, { "Content-Type": type + "; charset=utf-8" });
    res.end(data);
  }
  if (req.headers.host !== host) return end(403, "Use " + origin);
  if (req.method === "GET" && req.url === "/")
    return end(200, html, "text/html");
  if (req.method === "GET" && req.url === "/live.js")
    return end(200, client, "text/javascript");
  if (req.method !== "POST" || req.headers.origin !== origin)
    return end(403, "Invalid origin");
  try {
    let b = "";
    for await (const chunk of req) {
      b += chunk;
      if (b.length > 8192) return end(413, "Too large");
    }
    let { app, role, message, signature } = JSON.parse(b);
    if (
      !/^keyway_[A-Za-z0-9_-]{3,100}$/.test(app) ||
      !["creator", "tester"].includes(role)
    )
      return end(400, "Check the public app ID");
    const now = Date.now();
    for (const [m, x] of challenges) if (x.expires <= now) challenges.delete(m);
    if (req.url === "/challenge") {
      const expires = now + 180000;
      const m = [
        "Frictionless · local identity check only",
        origin,
        app,
        role,
        "Expires " + new Date(expires).toISOString(),
        randomBytes(24).toString("hex"),
      ].join("\n");
      challenges.set(m, { app, role, expires });
      return end(200, m);
    }
    if (req.url === "/verify") {
      const item = challenges.get(message);
      challenges.delete(message);
      if (
        !item ||
        item.app !== app ||
        item.role !== role ||
        signature?.signType !== "CkbSecp256k1" ||
        !(await ccc.Signer.verifyMessage(message, signature))
      )
        return end(401, "Invalid, expired or reused challenge");
      return end(200, "Signature verified for this challenge");
    }
    end(404, "Unknown");
  } catch {
    end(400, "Verification failed");
  }
}).listen(5173, "127.0.0.1", () => console.log(origin));
