import type { Metadata } from "next";
import Link from "next/link";
import Header from "@/components/Header";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="site">
      <Header home="/" switchTo={{ href: "/business", label: "I own a venue" }} />
      <main id="main" className="wrap lost">
        <h1 className="display">This page does not exist</h1>
        <p className="lead">The link may be old, or a letter is missing in the address.</p>
        <div className="actions">
          <Link href="/venues?city=all" className="btn btn-primary">See all venues</Link>
          <Link href="/" className="btn btn-secondary">Go to the start</Link>
        </div>
      </main>
    </div>
  );
}
