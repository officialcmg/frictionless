import type { Metadata } from "next";
import { AskFollowUp } from "../../../../../../components/studies/study.tsx";

export const metadata: Metadata = { title: "Ask a follow-up" };

export default async function Page({ params }: { params: Promise<{ id: string; attemptId: string }> }) {
  return <AskFollowUp {...await params} />;
}
