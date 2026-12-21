import type { Metadata } from "next";
import { CashFlowView } from "@/views/reports";

export const metadata: Metadata = { title: "Cash flow" };
export default function Page() {
  return <CashFlowView />;
}
