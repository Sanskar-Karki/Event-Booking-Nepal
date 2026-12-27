import Header from "@/components/Header";
import Footer from "@/components/Footer";

export default function GuestLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="theme-guest">
      <a href="#main" className="skip">Skip to content</a>
      <Header
        home="/venues"
        nav={[]}
        switchTo={{ href: "/business", label: "I own a venue" }}
      />
      <main id="main">{children}</main>
      <Footer note="Party venues in the Kathmandu Valley" links={[{ href: "/venues", label: "Venues" }, { href: "/business", label: "For venue owners" }]} />
    </div>
  );
}
