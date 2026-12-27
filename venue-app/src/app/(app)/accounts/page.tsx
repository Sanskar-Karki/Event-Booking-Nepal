import type { Metadata } from "next";
import { AccountsView } from "@/views/books";

export const metadata: Metadata = { title: "Account list" };
export default function Page() {
  return <AccountsView />;
}
