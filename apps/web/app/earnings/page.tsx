import type { Metadata } from "next";
import { Earnings } from "../../components/money/hub.tsx";

export const metadata: Metadata = { title: "Earnings" };

export default function Page() {
  return <Earnings />;
}
