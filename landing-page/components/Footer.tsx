import Link from "next/link";

export default function Footer({ note, links }: { note: string; links: { href: string; label: string }[] }) {
  return (
    <footer className="footer">
      <div className="wrap footer-inner">
        <p>© {new Date().getFullYear()} Sewa · {note}</p>
        <nav aria-label="Footer">
          {links.map((l) => <Link key={l.href} href={l.href}>{l.label}</Link>)}
          <Link href="/">Main menu</Link>
        </nav>
      </div>
    </footer>
  );
}
