import Footer from "@/components/Footer";
import Header from "@/components/Header";
import "@/styles/controls.css";
import "@/styles/guest.css";

export default function GuestLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="site">
      <a href="#main" className="skip">Skip to content</a>
      <Header home="/venues" switchTo={{ href: "/business", label: "I own a venue" }} />
      <main id="main">{children}</main>
      <Footer note="Party palaces in the Kathmandu Valley" links={[{ href: "/venues?city=all", label: "All venues" }, { href: "/business", label: "For venue owners" }]} />
    </div>
  );
}
