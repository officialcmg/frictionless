import type { Metadata } from "next";
import { Invite } from "../../../../components/studies/invite.tsx";

export const metadata: Metadata = { title: "Invite testers" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Invite id={(await params).id} />;
}
