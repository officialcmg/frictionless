import type { Metadata } from "next";
import { Retest } from "../../../../components/studies/retest.tsx";

export const metadata: Metadata = { title: "Compare retest" };

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ finding?: string }>;
}) {
  const { id } = await params;
  const { finding } = await searchParams;
  return <Retest key={id + finding} id={id} findingId={finding} />;
}
