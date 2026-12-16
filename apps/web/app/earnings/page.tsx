import type { Metadata } from "next";
import { Earnings } from "../../components/money/hub.tsx";

export const metadata: Metadata = { title: "Earnings" };

export default async function Page({ searchParams }: { searchParams: Promise<{ review?: string; kind?: string }> }) {
  const { review, kind } = await searchParams;
  return <Earnings review={review} kind={kind} />;
}
