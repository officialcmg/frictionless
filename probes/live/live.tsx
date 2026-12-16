import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  KeyWayProvider,
  useCkbWallet,
  useFiber,
  useKeyWay,
} from "@ckb-keyway/react";
const app = "keyway_Ue_AM82ZlDkVAeah0lFinqIh";
const unit = 100000000n;
const hex = (x: bigint): `0x${string}` =>
  ("0x" + x.toString(16)) as `0x${string}`;
const ckb = (x: bigint) => Number(x) / 1e8 + " CKB";
const role = location.hash === "#tester" ? "tester" : "creator";
const isTester = role === "tester";
const key = (s: string) => "ft-proof-" + app + role + s;
const norm = (v: string) => v ? "0x"+v.replace(/^0x/i,"").toLowerCase() : "";
const valid = (s: string) => /^0x0[23][a-f0-9]{64}$/i.test(s);
const feeCap = unit;
let expected: { node: string; amount: bigint } | undefined;
async function post(path: string, payload = {}) {
  const r = await fetch("/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ app, role, ...payload }),
  });
  if (!r.ok) throw Error("Challenge rejected. Try a fresh signature.");
  return r.text();
}
function Main() {
  const auth = useKeyWay(),
    w = useCkbWallet(),
    f = useFiber();
  const [msg, set] = useState("Sign in with your " + role + " test account.");
  const [busy, lock] = useState(false),
    [self, identify] = useState(""),
    [peer, choose] = useState(localStorage.getItem(key("peer")) || "");
  const [addr, address] = useState(""),
    [recipient, who] = useState(""),
    [invoice, put] = useState(""),
    [amount, select] = useState(300);
  const [verified, verify] = useState(""),
    [checked, estimate] = useState("");
  const running = f.status === "running" && f.node && self;
  const authenticated = w.publicKey && verified === w.publicKey;
  const store = key(self + ":" + amount);
  const match = f.channels.filter(
    (x) =>
      x.status === "ready" &&
      x.asset.kind === "ckb" &&
      norm(x.peer) === peer,
  );
  function button(label: string, fn: () => Promise<string>, disabled = false) {
    return (
      <button
        disabled={busy || disabled}
        onClick={async () => {
          lock(true);
          set("Checking…");
          try {
            set(await fn());
          } catch (e) {
            set(
              (e instanceof Error ? e.message : "Operation unsuccessful")
                .replace(/0x[\da-f]{30,}|fibt\w+/gi, "[reference]")
                .slice(0, 200),
            );
          } finally {
            expected = undefined;
            lock(false);
          }
        }}
      >
        {label}
      </button>
    );
  }
  async function status() {
    const hash = localStorage.getItem(store) as `0x${string}` | null;
    if (!hash) throw Error("No recorded invoice for this account and amount.");
    const result = isTester
      ? await f.getInvoice({ payment_hash: hash })
      : await f.node!.getPayment({ payment_hash: hash });
    await f.refreshChannels();
    let route = "";
    if ("routers" in result) {
      const paths = result.routers || [];
      route =
        paths.length &&
        paths.every((r) => r.nodes.some((n) => norm(n.pubkey) === peer))
          ? " · Selected peer in route"
          : " · Route not confirmed";
    }
    if (result.status === "Success" || result.status === "Paid")
      localStorage.setItem(store + "ok", hash);
    return (
      String(result.status) +
      " · " +
      amount +
      " test CKB" +
      route +
      ("fee" in result ? " · Fee " + ckb(BigInt(result.fee)) : "")
    );
  }
  async function inspect() {
    if (
      !valid(recipient) ||
      recipient === self ||
      !valid(peer) ||
      peer === recipient ||
      peer === self
    )
      throw Error("Enter distinct tester and peer public keys.");
    if (!invoice.startsWith("fibt")) throw Error("Testnet invoices only.");
    const parsed = (await f.parseInvoice({ invoice })).invoice;
    const attrs = parsed.data.attrs;
    if (
      parsed.currency !== "Fibt" ||
      BigInt(parsed.amount || 0) !== BigInt(amount) * unit ||
      attrs.some((x) => "udt_script" in x) ||
      !attrs.some(
        (x) => "payee_public_key" in x && norm(x.payee_public_key) === recipient,
      )
    )
      throw Error("Invoice amount, asset or payee does not match.");
    const hash = parsed.data.payment_hash;
    const exp = attrs.find((x) => "expiry_time" in x);
    if (
      !exp ||
      BigInt(parsed.data.timestamp) + 1000n * BigInt(exp.expiry_time) <=
        BigInt(Date.now())
    )
      throw Error("Invoice expired or missing expiry.");
    if (localStorage.getItem(store) || localStorage.getItem(key(hash)))
      throw Error("Already attempted. Check status instead of paying again.");
    const channels = await f.refreshChannels();
    if (
      !channels.some(
        (x) =>
          norm(x.peer) === peer &&
          x.status === "ready" &&
          x.asset.kind === "ckb" &&
          x.canSend >= BigInt(amount) * unit,
      )
    )
      throw Error("No funded sender channel to this peer.");
    const q = await f.estimatePayment({ invoice, max_fee_amount: hex(feeCap) });
    if (!q.routable) throw Error(q.error.code);
    if (q.fee > feeCap) throw Error("Fee exceeds the test ceiling.");
    return { hash, fee: q.fee };
  }
  const followBlocked =
    amount === 100 && !localStorage.getItem(key(self + ":300ok"));
  return (
    <main>
      <small>FRICTIONLESS / CKB TESTNET</small>
      <h1>{isTester ? "Tester" : "Creator"} · Fiber proof</h1>
      <output aria-live="polite">{msg}</output>
      <section>
        <h2>1. Account</h2>
        <p>
          Use a separate browser profile for each role. Keep both windows open.
          Enter codes only in the CKB Keyway dialog.
        </p>
        {!auth.authenticated ? (
          <button disabled={!auth.ready} onClick={() => void auth.login()}>
            Sign in by email
          </button>
        ) : (
          <>
            <div>
              Wallet · {w.status} ·{" "}
              {w.balance === undefined ? "Checking balance" : ckb(w.balance)}
            </div>
            <details>
              <summary>Testnet deposit address</summary>
              {w.address}
            </details>
            {button(
              authenticated ? "Verify again" : "Verify wallet signature",
              async () => {
                const message = await post("challenge");
                const signature = await w.signer!.signMessage(message);
                if (
                  signature.identity.toLowerCase() !==
                  w.publicKey!.toLowerCase()
                )
                  throw Error("Signature does not match wallet");
                const result = await post("verify", { message, signature });
                verify(w.publicKey!);
                return result;
              },
              !w.signer || !w.publicKey,
            )}
            {button(
              "Start hosted Fiber",
              async () => {
                await f.start();
                return "Hosted node started. Read its public identity and balances.";
              },
              !authenticated || f.status === "running",
            )}
            {button(
              "Read node and balances",
              async () => {
                const info = await f.node!.nodeInfo();
                identify(norm(info.pubkey));
                const channels = await f.refreshChannels();
                await w.refreshBalance();
                return "Read " + channels.length + " channels · " + f.fiberNode;
              },
              !authenticated || !f.node,
            )}
            <button
              className="alt"
              onClick={async () => {
                await auth.logout();
                location.reload();
              }}
            >
              Sign out
            </button>
          </>
        )}
      </section>
      {running && authenticated && (
        <>
          <section>
            <h2>2. Shared peer</h2>
            <label>
              Your public node ID
              <input readOnly value={self} />
            </label>
            {f.channels.map((x) => (
              <div key={x.id}>
                {x.status} · {x.peer.slice(0, 12)}… ·{" "}
                {x.asset.kind === "ckb"
                  ? "Send " + ckb(x.canSend) + " · Receive " + ckb(x.canReceive)
                  : "Other asset"}
              </div>
            ))}
            <label>
              Shared peer public key
              <input
                placeholder="0x02… or 0x03…"
                value={peer}
                onChange={(e) => {
                  choose(norm(e.target.value.trim()));
                  localStorage.setItem(key("peer"), e.target.value.trim());
                  estimate("");
                }}
              />
            </label>
            <p>
              {match.length
                ? "Ready channel found."
                : "No ready channel to this peer."}
            </p>
            <details>
              <summary>Operator setup · explicit approval required</summary>
              <label>
                Public TCP multiaddress
                <input
                  value={addr}
                  onChange={(e) => address(e.target.value.trim())}
                />
              </label>
              {button(
                "Review peer connection",
                async () => {
                  await f.node!.connectPeer({ address: addr });
                  return "Connection requested. Check peer before funding.";
                },
                !valid(peer) || !addr,
              )}
              {button(
                "Check peer connection",
                async () => {
                  const peers = await f.node!.listPeers();
                  if (!peers.peers.some((x) => norm(x.pubkey) === peer))
                    throw Error("Selected peer is not connected.");
                  return "Connected to selected peer.";
                },
                !valid(peer),
              )}
              {button(
                "Review 1,000 test CKB channel",
                async () => {
                  const list = await f.refreshChannels();
                  if (
                    list.some(
                      (x) =>
                        norm(x.peer) === peer &&
                        !["failed", "closed"].includes(x.status),
                    )
                  )
                    throw Error("Existing channel found. Check its status.");
                  const peers = await f.node!.listPeers();
                  if (!peers.peers.some((x) => norm(x.pubkey) === peer))
                    throw Error("Selected peer is not connected.");
                  if (
                    !confirm(
                      "Open a 1,000 test CKB channel to " +
                        peer +
                        "? Review all reserves and fees in the SDK.",
                    )
                  )
                    return "Cancelled";
                  const result = await f.openChannel(
                    { peer, fundingAmount: 1000n * unit, public: true },
                    (s) => set(s),
                  );
                  return result.feeReserveError
                    ? "Channel open. Reserve failed. Stop and investigate."
                    : "Channel ready. Check capacity.";
                },
                !valid(peer) || peer === self || !!match.length,
              )}
            </details>
          </section>
          <section>
            <h2>3. Test reward</h2>
            <select
              aria-label="Payment"
              value={amount}
              onChange={(e) => {
                select(Number(e.target.value));
                put("");
                estimate("");
              }}
            >
              <option value="300">Attempt · 300 CKB</option>
              <option value="100">Follow-up · 100 CKB</option>
            </select>
            {followBlocked && <p>Check the 300 CKB receipt first.</p>}
            {isTester ? (
              button(
                "Create or retrieve invoice",
                async () => {
                  const previous = localStorage.getItem(store) as
                    `0x${string}` | null;
                  if (previous) {
                    const old = await f.getInvoice({ payment_hash: previous });
                    put(old.invoice_address);
                    return old.status;
                  }
                  const channels = await f.refreshChannels();
                  if (
                    !channels.some(
                      (x) =>
                        x.status === "ready" &&
                        x.asset.kind === "ckb" &&
                        norm(x.peer) === peer &&
                        x.canReceive >=
                          BigInt(amount === 300 ? 400 : 100) * unit,
                    )
                  )
                    throw Error(
                      "Insufficient incoming capacity from selected peer.",
                    );
                  const created = await f.createInvoice({
                    amount: hex(BigInt(amount) * unit),
                    expiry: "0xe10",
                    description: "Frictionless pilot " + amount,
                  });
                  localStorage.setItem(
                    store,
                    created.invoice.data.payment_hash,
                  );
                  put(created.invoice_address);
                  return "Share this invoice only with the creator.";
                },
                followBlocked || !valid(peer),
              )
            ) : (
              <label>
                Tester’s public node ID
                <input
                  value={recipient}
                  onChange={(e) => {
                    who(norm(e.target.value.trim()));
                    estimate("");
                  }}
                />
              </label>
            )}
            <label>
              Testnet invoice
              <textarea
                rows={4}
                readOnly={isTester}
                value={invoice}
                onChange={(e) => {
                  put(e.target.value.trim());
                  estimate("");
                }}
              />
            </label>
            {!isTester && (
              <>
                {button(
                  "Check route and fee",
                  async () => {
                    const q = await inspect();
                    estimate(q.hash);
                    return "Route available · Estimated fee " + ckb(q.fee);
                  },
                  followBlocked || !invoice,
                )}
                {button(
                  "Review payment",
                  async () =>
                    navigator.locks.request(store, async () => {
                      const q = await inspect();
                      if (q.hash !== checked)
                        throw Error("Recheck route first.");
                      expected = {
                        node: recipient,
                        amount: BigInt(amount) * unit,
                      };
                      localStorage.setItem(store, q.hash);
                      localStorage.setItem(key(q.hash), "attempted");
                      await f.payInvoice(invoice, {
                        max_fee_amount: hex(feeCap),
                      });
                      return status();
                    }),
                  followBlocked || !checked,
                )}
              </>
            )}
            {button("Check saved payment status", status)}
            <p>
              One attempt per amount and account. After interruption, check
              status. Never resend an uncertain payment.
            </p>
          </section>
        </>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(
  <KeyWayProvider
    appId={app}
    appName="Frictionless"
    theme="light"
    fiberNode="hosted"
    approveFiberPayment={async (p) =>
      !!expected &&
      p.network === "CKB testnet" &&
      p.asset === "ckb" &&
      !p.keysend &&
      norm(p.payee || "") === expected.node &&
      BigInt(p.amount) === expected.amount &&
      BigInt(p.fee) <= feeCap &&
      confirm(
        "Send " +
          p.amountText +
          " to " +
          p.payee +
          " on testnet? Estimated fee " +
          p.feeText +
          ". Maximum fee 1 CKB.",
      )
    }
  >
    <Main />
  </KeyWayProvider>,
);
