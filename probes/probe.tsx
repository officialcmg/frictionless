import { createRoot } from "react-dom/client";
import {
  KeyWayProvider,
  useKeyWay,
  useFiber,
  useCkbWallet,
} from "@ckb-keyway/react";
function Main() {
  const auth = useKeyWay(),
    wallet = useCkbWallet(),
    f = useFiber();
  async function check(invoice: string, hash: `0x${string}`) {
    await f.start();
    await f.refreshChannels();
    const balances = f.channels
      .filter((x) => x.status === "ready" && x.asset.kind === "ckb")
      .map((x) => [x.canSend, x.canReceive]);
    const inv = await f.createInvoice({
      amount: "0x6fc23ac00",
      expiry: "0xe10",
      description: "Study 01",
    });
    const parsed = await f.parseInvoice({ invoice });
    const est = await f.estimatePayment({ invoice, max_fee_amount: "0x186a0" });
    if (!est.routable) throw Error(est.error.code);
    const paid = await f.payInvoice(invoice, { max_fee_amount: "0x186a0" });
    const got = await f.getInvoice({ payment_hash: hash });
    const sent = await f.node!.getPayment({ payment_hash: hash });
    return [
      paid.status,
      got.status,
      sent.status,
      inv.invoice_address,
      balances,
      parsed,
      wallet.address,
    ];
  }
  return <button onClick={auth.login}>Sign in</button>;
}
createRoot(document.getElementById("root")!).render(
  <KeyWayProvider
    appId="keyway_fixture"
    appName="Frictionless"
    theme="light"
    approveFiberPayment={async (preview) => false}
  >
    <Main />
  </KeyWayProvider>,
);
