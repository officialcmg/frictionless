import type { Metadata } from "next";
import { ReviewAttempt } from "../../../../../components/studies/study.tsx";

export const metadata: Metadata = { title: "Review evidence" };

export default async function Page({ params }: { params: Promise<{ id: string; attemptId: string }> }) {
  return <ReviewAttempt {...await params} />;
}
