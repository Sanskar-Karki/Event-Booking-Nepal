import type { Metadata } from "next";
import { SlipView } from "@/views/slip";

export const metadata: Metadata = { title: "Booking slip" };
export default async function Page({ params }: PageProps<"/print/booking/[id]">) {
  return <SlipView id={(await params).id} />;
}
