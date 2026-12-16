import type { Metadata } from "next";
import { EditStudy } from "../../../../components/studies/edit.tsx";

export const metadata: Metadata = { title: "Create a study" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ step?: string }> }) {
  const step = Number((await searchParams).step);
  return <EditStudy id={(await params).id} step={step === 2 || step === 3 ? step : 1} />;
}
