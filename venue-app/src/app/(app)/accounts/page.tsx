import type { Metadata } from "next";
import { AccountsView } from "@/views/books";

export const metadata: Metadata = { title: "Accounts" };
export default function Page() {
  return <AccountsView />;
}
