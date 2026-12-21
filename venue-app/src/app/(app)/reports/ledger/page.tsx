import type { Metadata } from "next";
import { LedgerView } from "@/views/reports";

export const metadata: Metadata = { title: "Account ledger" };
export default function Page() {
  return <LedgerView />;
}
