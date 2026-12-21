import type { Metadata } from "next";
import { BillsView } from "@/views/bills";

export const metadata: Metadata = { title: "Bills" };
export default function Page() {
  return <BillsView />;
}
