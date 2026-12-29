import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { TeamShell } from "@/components/TeamShell";
import { COOKIE } from "@/server/core/auth";
import { visitor } from "@/server/core/whoami";

export const metadata: Metadata = { title: "Venues" };

/** For the team that runs the service. Nobody else learns that the page exists. */
export default async function PlatformLayout({ children }: LayoutProps<"/platform">) {
  const me = await visitor((await cookies()).get(COOKIE)?.value);
  if (!me) redirect("/login?next=/platform");
  if (!me.person.service) notFound();
  return <TeamShell person={me.person} atVenue={me.venues.length > 0}>{children}</TeamShell>;
}
