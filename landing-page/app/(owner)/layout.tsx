import Footer from "@/components/Footer";
import Header from "@/components/Header";
import { site, start } from "@/lib/site";
import "@/styles/business.css";

const signIn = site.appUrl ? [{ href: `${site.appUrl}/login`, label: "Sign in" }] : [];
const links = [
  { href: "/business#how", label: "How it works" },
  { href: "/business#bookings", label: "Bookings" },
  { href: "/business#accounts", label: "Accounts" },
  { href: "/business#questions", label: "Questions" },
  ...signIn,
];

export default function OwnerLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="site">
      <a href="#main" className="skip">Skip to content</a>
      <Header home="/business" brand="for Business" links={links} cta={start} switchTo={{ href: "/venues", label: "I’m a guest" }} />
      <main id="main">{children}</main>
      <Footer note="Bookings and accounts for party palaces" links={[{ href: "/venues", label: "Find a venue" }, ...signIn]} />
    </div>
  );
}
