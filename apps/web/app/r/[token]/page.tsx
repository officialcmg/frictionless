import type { Metadata } from "next";
import { PublicReport } from "../../../components/studies/public-report.tsx";

export const metadata: Metadata = { title: "Shared report", robots: { index: false }, referrer: "no-referrer" };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  return <PublicReport path={`/r/${(await params).token}`} />;
}
