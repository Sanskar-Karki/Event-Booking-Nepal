import type { Metadata } from "next";
import { BillsView } from "@/views/bills";

export const metadata: Metadata = { title: "Suppliers" };
export default function Page() {
  return <BillsView />;
}
