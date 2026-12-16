import type { Metadata } from "next";
import { Payouts } from "../../../../components/studies/study.tsx";

export const metadata: Metadata = { title: "Payouts" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Payouts id={(await params).id} />;
}
