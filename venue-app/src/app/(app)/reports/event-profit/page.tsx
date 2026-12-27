import type { Metadata } from "next";
import { EventProfitView } from "@/views/reports";

export const metadata: Metadata = { title: "Profit per event" };
export default function Page() {
  return <EventProfitView />;
}
