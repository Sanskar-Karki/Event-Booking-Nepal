import type { Metadata } from "next";
import { SupplierView } from "@/views/bills";

export const metadata: Metadata = { title: "Supplier" };
export default async function Page({ params }: PageProps<"/suppliers/[id]">) {
  return <SupplierView id={(await params).id} />;
}
