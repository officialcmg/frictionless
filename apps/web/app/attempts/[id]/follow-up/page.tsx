import type { Metadata } from "next";
import { FollowUp } from "../../../../components/testing/attempt.tsx";

export const metadata: Metadata = { title: "Follow-up", robots: { index: false } };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <FollowUp id={(await params).id} />;
}
