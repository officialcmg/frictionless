import type { Metadata } from "next";
import { Explore } from "../../components/testing/explore.tsx";

export const metadata: Metadata = { title: "Explore tests" };

export default function Page() {
  return <Explore />;
}
