import Link from "next/link";
import { ArrowLeftRight } from "lucide-react";
import ThemeToggle from "./ThemeToggle";

type Item = { href: string; label: string };

export default function Header({
  home, brand, nav, cta, switchTo, extra, center,
}: {
  home: string;
  brand?: string;
  nav: Item[];
  cta?: Item;
  switchTo: Item;
  extra?: React.ReactNode;
  /** Sits between the logo and the links, such as the guest search bar. */
  center?: React.ReactNode;
}) {
  return (
    <header className="header">
      <div className="wrap header-inner">
        <Link href={home} className="logo" aria-label={`Sewa ${brand ?? ""} home`}>
          <span className="logo-mark" aria-hidden />
          Sewa{brand && <span className="logo-sub">{brand}</span>}
        </Link>
        {center}
        <nav aria-label="Main">
          {extra}
          {nav.map((n) => <Link key={n.href} href={n.href} className="nav-link">{n.label}</Link>)}
          <Link href={switchTo.href} className="nav-switch with-icon">
            <ArrowLeftRight size={14} strokeWidth={1.5} aria-hidden />{switchTo.label}
          </Link>
          <ThemeToggle />
          {cta && <Link href={cta.href} className="nav-cta">{cta.label}</Link>}
        </nav>
      </div>
    </header>
  );
}
