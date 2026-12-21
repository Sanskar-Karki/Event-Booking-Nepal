import type { Metadata } from "next";
import { LoginForm } from "./form";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic"; // DEMO_LOGINS is read when the page is opened, not when the app is built

export default function Login() {
  return <LoginForm demo={process.env.DEMO_LOGINS === "1"} />;
}
