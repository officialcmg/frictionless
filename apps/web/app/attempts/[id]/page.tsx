import type { Metadata } from "next";
import { Attempt } from "../../../components/testing/attempt.tsx";

export const metadata: Metadata = { title: "Your attempt", robots: { index: false } };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Attempt id={(await params).id} />;
}
