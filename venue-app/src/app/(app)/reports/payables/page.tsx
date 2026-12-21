import type { Metadata } from "next";
import { PayablesView } from "@/views/reports";

export const metadata: Metadata = { title: "Suppliers to pay" };
export default function Page() {
  return <PayablesView />;
}
