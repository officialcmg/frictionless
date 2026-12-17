import type { Metadata } from "next";
import { ReceiveSetup } from "../../../components/money/receive.tsx";

export const metadata: Metadata = { title: "Get set up to be paid" };

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  // Only ever back to a page of ours.
  return <ReceiveSetup next={typeof next === "string" && /^\/[a-zA-Z0-9]/.test(next) ? next : undefined} />;
}
