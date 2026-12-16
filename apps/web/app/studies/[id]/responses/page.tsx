import type { Metadata } from "next";
import { Responses } from "../../../../components/studies/study.tsx";

export const metadata: Metadata = { title: "Responses" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Responses id={(await params).id} />;
}
