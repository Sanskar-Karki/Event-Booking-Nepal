import type { Metadata } from "next";
import { ProfitLossView } from "@/views/reports";

export const metadata: Metadata = { title: "Profit and loss" };
export default function Page() {
  return <ProfitLossView />;
}
