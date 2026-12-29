import Link from "next/link";
import type { Item } from "./Header";

export default function Footer({ note, links }: { note: string; links: Item[] }) {
  return (
    <footer className="footer">
      <div className="wrap footer-inner">
        <p><strong>Sewa</strong> {note}</p>
        <nav aria-label="Footer">
          {links.map((l) => <Link key={l.href} href={l.href}>{l.label}</Link>)}
        </nav>
      </div>
    </footer>
  );
}
