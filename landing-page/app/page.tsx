import type { Metadata } from "next";
import Intro from "@/components/Intro";
import { venues } from "@/lib/venues";
import "@/styles/intro.css";

export const metadata: Metadata = {
  title: { absolute: "Sewa | Party palaces, and the app that runs them" },
  alternates: { canonical: "/" },
};

export default function Start() {
  return <Intro photo={venues[0].photos[0].src} />;
}
