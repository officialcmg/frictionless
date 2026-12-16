import type { Metadata } from "next";
import { HowBalancesWork } from "../../../components/money/hub.tsx";

export const metadata: Metadata = { title: "How balances work" };

export default function Page() {
  return <HowBalancesWork />;
}
