// A pretend payment network for browser tests. No CKB, no KeyWay, no outside connections.
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { bech32m } from "@scure/base";

const invoices = new Map();
const find = (key) => [...invoices.values()].find((i) => i.invoice === key || i.paymentHash === key);
const fee = 3_000_000;
// How the next payment behaves: ok, lost (goes through but the reply never arrives), stuck, fails, noroute, dear (fee too high)
let mode = "ok";

// Like our payment node: opens a channel only when the real API says this person's node may have one.
const internal = async (path, body) => (await fetch(`http://localhost:4101/internal${path}`, {
  method: "POST", headers: { authorization: `Bearer ${"e2e-only-".repeat(5)}`, "content-type": "application/json" }, body: JSON.stringify(body),
})).json();

const routes = {
  "/open": async ({ node, amount }) => {
    const temporaryId = `0x${randomBytes(32).toString("hex")}`;
    const { accept, funding } = await internal("/channels/check", { node, temporaryId, fundingAmount: amount });
    if (!accept) throw new Error("Our payment node didn't accept this account.");
    await internal("/channels/accepted", { node, temporaryId, channelId: temporaryId });
    await internal("/channels/funded", { node, temporaryId });
    return { funding };
  },
  "/mode": (body) => { mode = body.mode; return {}; },
  "/lostreply": () => ({ lost: mode === "new" }),
  "/room": () => ({ room: mode === "noroom" ? "15100000000" : mode === "new" ? "0" : "45000000000" }),
  "/sends": ({ paymentHash }) => ({ count: find(paymentHash)?.sends ?? 0 }),
  "/request": ({ amount }) => {
    if (mode === "noroom") throw new Error("Your account isn't ready to receive this reward yet. It's still owed to you. Adding money to your wallet won't fix this.");
    const item = { amount, invoice: bech32m.encode(`fibt${amount}`, bech32m.toWords(randomBytes(180)), false), paymentHash: `0x${randomBytes(32).toString("hex")}`, sent: "unknown", received: "waiting", sends: 0 };
    invoices.set(item.paymentHash, item);
    return { invoice: item.invoice, paymentHash: item.paymentHash, expiresAt: new Date(Date.now() + 86_000_000).toISOString(),
      viaNode: mode === "nohint" ? null : `0x02${"ab".repeat(32)}` };
  },
  "/read": ({ invoice }) => { const i = find(invoice); return { amount: mode === "mismatch" ? "1" : i.amount, paymentHash: i.paymentHash, testnetCkb: true }; },
  "/quote": ({ invoice, maxFee, viaNode }) => {
    // Like the real network: a private channel can only be reached through its node.
    if (mode === "noroute" || !viaNode) throw new Error("No payment route was found.");
    return { asset: "ckb", amount: find(invoice).amount, fee: String(mode === "dear" ? Number(maxFee) + 1 : fee), payee: "02" + "ab".repeat(30) + "90a4" };
  },
  "/pay": ({ invoice }) => {
    const i = find(invoice);
    i.sends += 1;
    if (mode === "stuck") { i.sent = "pending"; throw new Error("The connection timed out."); }
    if (mode === "fails") { i.sent = "failed"; throw new Error("The payment failed."); }
    i.sent = "succeeded"; i.received = "paid";
    if (mode === "lost") throw new Error("The connection timed out.");
    return {};
  },
  "/sent": ({ paymentHash }) => ({ status: find(paymentHash).sent }),
  "/received": ({ paymentHash }) => ({ status: find(paymentHash).received }),
  "/cancel": ({ paymentHash }) => { const i = find(paymentHash); if (i.received === "waiting") i.received = "closed"; if (i.sent === "pending") i.sent = "failed"; return { closed: i.received === "closed" }; },
};

createServer((request, response) => {
  const send = (status, body) => response.writeHead(status, { "access-control-allow-origin": "*", "content-type": "application/json" }).end(JSON.stringify(body));
  if (request.method === "GET") return send(200, { ok: true });
  let data = "";
  request.on("data", (chunk) => { data += chunk; }).on("end", async () => {
    try { send(200, await routes[new URL(request.url, "http://x").pathname](JSON.parse(data))); } catch (error) { send(400, { error: error.message }); }
  });
}).listen(4200, "localhost");
