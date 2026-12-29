import type { Metadata } from "next";
import { known } from "@/server/core/auth";
import { serviceContact } from "@/server/core/plan";
import { signUpOpen } from "@/server/core/signup";
import { LoginForm, type Sample } from "./form";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic"; // the settings are read when the page is opened, not when the app is built

export default async function Login() {
  // only the ones this database has: older sample data knows fewer
  const demo = process.env.DEMO_LOGINS === "1" ? await known(DEMO.map((d) => d.phone)).catch(() => []) : [];
  return <LoginForm demo={DEMO.filter((d) => demo.includes(d.phone))} signUp={signUpOpen()} contact={serviceContact()} />;
}

const DEMO: Sample[] = [
  { name: "Krishna Shrestha", role: "Owner", sees: "Everything, both venues", phone: "9851000001" },
  { name: "Ram Bahadur Thapa", role: "Manager", sees: "Bookings, payments and reports", phone: "9851000002" },
  { name: "Sabina Gurung", role: "Front desk", sees: "Bookings and payments", phone: "9851000003" },
  { name: "Bishnu Adhikari", role: "Accountant", sees: "The books, both venues", phone: "9851000004" },
  { name: "Dil Kumar Rai", role: "Kitchen", sees: "What to cook, without prices", phone: "9851000005" },
  { name: "Maya Maharjan", role: "New owner", sees: "An empty venue in its first days", phone: "9800000011" },
  { name: "Nisha Tamang", role: "The team behind Sewa", sees: "All venues and until when they paid", phone: "9800000001" },
];
