import type { Metadata } from "next";
import { MoveToWallet } from "../../../components/money/funds.tsx";

export const metadata: Metadata = { title: "Move to wallet" };

export default function Page() {
  return <MoveToWallet />;
}
