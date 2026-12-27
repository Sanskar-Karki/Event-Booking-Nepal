import type { Metadata } from "next";
import { TakingsView } from "@/views/reports";

export const metadata: Metadata = { title: "Cash check by staff" };
export default function Page() {
  return <TakingsView />;
}
