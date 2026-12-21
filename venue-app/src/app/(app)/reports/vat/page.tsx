import type { Metadata } from "next";
import { VatView } from "@/views/reports";

export const metadata: Metadata = { title: "VAT" };
export default function Page() {
  return <VatView />;
}
