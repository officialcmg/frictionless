import type { Metadata } from "next";
import { Findings } from "../../../components/studies/study.tsx";

export const metadata: Metadata = { title: "Findings" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Findings id={(await params).id} />;
}
