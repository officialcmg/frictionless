import type { Metadata } from "next";
import { SetUpPayments } from "../../../components/money/funds.tsx";

export const metadata: Metadata = { title: "Set up payments" };

export default function Page() {
  return <SetUpPayments />;
}
