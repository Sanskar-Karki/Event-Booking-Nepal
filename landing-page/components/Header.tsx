import Link from "next/link";
import { ArrowLeftRight } from "lucide-react";
import HeaderMenu from "./HeaderMenu";
import ThemeToggle from "./ThemeToggle";

export type Item = { href: string; label: string };

export default function Header({ home, brand, links = [], cta, switchTo }: {
  home: string;
  brand?: string;
  links?: Item[];
  cta?: Item;
  /** The way to the other side of the site */
  switchTo: Item;
}) {
  return (
    <header className="header">
      <div className="wrap header-inner">
        <Link href={home} className="logo">
          <span className="logo-mark" aria-hidden />
          <span>Sewa{brand && <span className="logo-sub"> {brand}</span>}</span>
        </Link>
        <div className="header-end">
          {links.length > 0 && (
            <nav aria-label="Main" className="header-links wide">
              {links.map((l) => <Link key={l.href} href={l.href}>{l.label}</Link>)}
            </nav>
          )}
          <Link href={switchTo.href} className={`header-switch${links.length ? " wide" : ""}`}>
            <ArrowLeftRight size={16} strokeWidth={1.5} aria-hidden />{switchTo.label}
          </Link>
          <ThemeToggle />
          {cta && <Link href={cta.href} className="btn btn-primary btn-sm">{cta.label}</Link>}
          {links.length > 0 && <HeaderMenu links={[...links, switchTo]} />}
        </div>
      </div>
    </header>
  );
}
