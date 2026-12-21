import type { Metadata } from "next";
import { MonthsView } from "@/views/books";

export const metadata: Metadata = { title: "Close month" };
export default function Page() {
  return <MonthsView />;
}
