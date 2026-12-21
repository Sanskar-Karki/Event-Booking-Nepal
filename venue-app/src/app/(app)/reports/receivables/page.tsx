import type { Metadata } from "next";
import { ReceivablesView } from "@/views/reports";

export const metadata: Metadata = { title: "Customers who owe" };
export default function Page() {
  return <ReceivablesView />;
}
