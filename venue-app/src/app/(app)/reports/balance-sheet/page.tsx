import type { Metadata } from "next";
import { BalanceSheetView } from "@/views/reports";

export const metadata: Metadata = { title: "Balance sheet" };
export default function Page() {
  return <BalanceSheetView />;
}
