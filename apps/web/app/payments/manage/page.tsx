import type { Metadata } from "next";
import { ManagePayments } from "../../../components/money/funds.tsx";

export const metadata: Metadata = { title: "Payment balance" };

export default function Page() {
  return <ManagePayments />;
}
