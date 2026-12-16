import type { Metadata } from "next";
import { AddFunds } from "../../../components/money/funds.tsx";

export const metadata: Metadata = { title: "Add funds" };

export default function Page() {
  return <AddFunds />;
}
