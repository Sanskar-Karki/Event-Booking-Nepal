import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { COOKIE } from "@/server/core/auth";
import { visitor, whoami } from "@/server/core/whoami";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const token = (await cookies()).get(COOKIE)?.value;
  const me = await whoami(token);
  if (!me) {
    const here = await visitor(token);
    redirect(!here ? "/login" : here.person.service && !here.venues.length ? "/platform" : "/start");
  }
  return <Shell me={me}>{children}</Shell>;
}
