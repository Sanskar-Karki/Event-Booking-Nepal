import type { Metadata } from "next";
import { TrialBalanceView } from "@/views/reports";

export const metadata: Metadata = { title: "Trial balance" };
export default function Page() {
  return <TrialBalanceView />;
}
