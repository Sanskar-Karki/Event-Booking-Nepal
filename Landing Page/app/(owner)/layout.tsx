import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { site } from "@/lib/site";

const signIn = site.appUrl ? [{ href: `${site.appUrl}/login`, label: "Sign in" }] : [];

export default function OwnerLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="theme-owner">
      <a href="#main" className="skip">Skip to content</a>
      <Header
        home="/business"
        brand="for Business"
        nav={[
          { href: "/business#story", label: "How it works" },
          { href: "/business#bookings", label: "Bookings" },
          { href: "/business#accounts", label: "Accounting" },
          { href: "/business#faq", label: "Questions" },
          ...signIn,
        ]}
        cta={{ href: "/business#contact", label: "Request a demo" }}
        switchTo={{ href: "/venues", label: "I'm a guest" }}
      />
      <main id="main">{children}</main>
      <Footer note="Booking and accounting for venues" links={[{ href: "/business#bookings", label: "Bookings" }, { href: "/business#accounts", label: "Accounting" }, { href: "/venues", label: "Find a venue" }, ...signIn]} />
    </div>
  );
}
