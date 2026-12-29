import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE } from "@/server/core/auth";
import { visitor } from "@/server/core/whoami";
import { StartView } from "./view";

export const metadata: Metadata = { title: "Choose a venue" };

/** For somebody who is signed in but not at a venue: they left the last one, or have a code to type in */
export default async function Start() {
  const me = await visitor((await cookies()).get(COOKIE)?.value);
  if (!me) redirect("/login?next=/start");
  return <StartView person={me.person} venues={me.venues} />;
}
