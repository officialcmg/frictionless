import type { Metadata } from "next";
import { StudyList } from "../../components/studies/list.tsx";

export const metadata: Metadata = { title: "My studies" };

export default function Page() {
  return <StudyList />;
}
