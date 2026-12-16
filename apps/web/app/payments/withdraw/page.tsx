import type { Metadata } from "next";
import { Withdraw } from "../../../components/money/funds.tsx";

export const metadata: Metadata = { title: "Withdraw" };

export default function Page() {
  return <Withdraw />;
}
