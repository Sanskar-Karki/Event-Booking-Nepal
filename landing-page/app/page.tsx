import type { Metadata } from "next";
import Intro from "@/components/Intro";
import { venues } from "@/lib/venues";

export const metadata: Metadata = {
  title: { absolute: "Sewa | Party venues and venue software in Nepal" },
  alternates: { canonical: "/" },
};

export default function Home() {
  return <Intro photo={venues[0].images[0]} />;
}
