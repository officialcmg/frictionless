import { bech32m } from "@scure/base";

/**
 * Reads the network and exact amount from a Fiber invoice, or returns undefined if it isn't an intact testnet one.
 * Both are written at the front of the invoice and covered by its checksum. The rest, including the payment hash,
 * is checked by the payer's own wallet before anything is sent.
 */
export function testnetInvoiceAmount(invoice: string): bigint | undefined {
  if (!/^[a-z0-9]+$/.test(invoice)) return undefined;
  try {
    const { prefix } = bech32m.decode(invoice as `${string}1${string}`, false);
    const amount = /^fibt([1-9]\d*)$/.exec(prefix)?.[1];
    return amount === undefined ? undefined : BigInt(amount);
  } catch { return undefined; }
}
