import type { Metadata } from "next";
import { Invitation } from "../../../components/testing/invitation.tsx";

export const metadata: Metadata = { title: "Study invitation", robots: { index: false }, referrer: "no-referrer" };

export default async function Page({ params }: { params: Promise<{ ref: string }> }) {
  return <Invitation path={`/s/${(await params).ref}`} />;
}
