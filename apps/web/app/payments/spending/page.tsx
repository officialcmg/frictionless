import type { Metadata } from "next";
import { Spending } from "../../../components/money/hub.tsx";

export const metadata: Metadata = { title: "Study spending" };

export default function Page() {
  return <Spending />;
}
