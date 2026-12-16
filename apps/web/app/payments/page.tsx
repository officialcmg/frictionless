import type { Metadata } from "next";
import { Overview } from "../../components/money/hub.tsx";

export const metadata: Metadata = { title: "Payments" };

export default function Page() {
  return <Overview />;
}
