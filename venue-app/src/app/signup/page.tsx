import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE, person } from "@/server/core/auth";
import { serviceContact } from "@/server/core/plan";
import { signUpOpen, trialDays } from "@/server/core/signup";
import { SignUpClosed, SignUpForm } from "./form";

export const metadata: Metadata = { title: "Open an account" };
export const dynamic = "force-dynamic";

export default async function SignUp() {
  // somebody with a login adds a venue to it instead
  if (await person((await cookies()).get(COOKIE)?.value)) redirect("/start");
  return signUpOpen() ? <SignUpForm days={trialDays()} /> : <SignUpClosed contact={serviceContact()} />;
}
