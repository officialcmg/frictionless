import type { Metadata } from "next";
import { Earnings } from "../../components/testing/earnings.tsx";

export const metadata: Metadata = { title: "Earnings" };

export default function Page() {
  return <Earnings />;
}
