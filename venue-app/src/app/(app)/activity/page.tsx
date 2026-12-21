import type { Metadata } from "next";
import { ActivityView } from "@/views/books";

export const metadata: Metadata = { title: "Activity" };
export default function Page() {
  return <ActivityView />;
}
