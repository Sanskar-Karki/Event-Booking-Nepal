import type { Metadata } from "next";
import { BooksView } from "@/views/ledger";

export const metadata: Metadata = { title: "Accounts" };
export default function Page() {
  return <BooksView />;
}
