import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { COOKIE } from "@/server/core/auth";
import { whoami } from "@/server/core/whoami";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const me = await whoami((await cookies()).get(COOKIE)?.value);
  if (!me) redirect("/login");
  return <Shell me={me}>{children}</Shell>;
}
