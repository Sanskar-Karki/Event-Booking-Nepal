import type { Metadata } from "next";
import { Mark } from "@/components/Door";
import { Button } from "@/ui/button";

export const metadata: Metadata = { title: "Page not found" };
export default function NotFound() {
  return (
    <main className="login">
      <div className="lost">
        <Mark size={36} />
        <h1 className="h3">This page does not exist</h1>
        <p className="text-sm muted">The address may be mistyped, or the link is an old one</p>
        <Button variant="primary" href="/">Go to Home</Button>
      </div>
    </main>
  );
}
