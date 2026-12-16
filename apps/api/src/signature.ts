import { ccc } from "@ckb-ccc/core";

export type SignatureInput = { signature: string; identity: string; signType: string };

/**
 * Returns the signer's public key when it signed exactly this message, otherwise undefined.
 * KeyWay accounts sign as CkbSecp256k1 with a compressed public key. Other types are refused.
 */
export async function verifiedIdentity(message: string, input: SignatureInput): Promise<string | undefined> {
  if (input.signType !== ccc.SignerSignType.CkbSecp256k1) return undefined;
  const identity = input.identity.toLowerCase();
  try {
    const valid = await ccc.Signer.verifyMessage(
      message,
      new ccc.Signature(input.signature, identity, ccc.SignerSignType.CkbSecp256k1),
    );
    return valid ? identity : undefined;
  } catch {
    return undefined;
  }
}
