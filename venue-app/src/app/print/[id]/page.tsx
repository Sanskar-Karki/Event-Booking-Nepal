import type { Metadata } from "next";
import { PrintView } from "@/views/print";

export const metadata: Metadata = { title: "Print" };
export default async function Page({ params }: PageProps<"/print/[id]">) {
  return <PrintView id={(await params).id} />;
}
