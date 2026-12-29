"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { ArrowLeft } from "lucide-react";
import { LIST_KEY } from "@/lib/search";

const ALL = "/venues?city=all";
const never = () => () => {};

/** Back to the list the way the guest left it */
export default function BackLink() {
  const href = useSyncExternalStore(never, () => sessionStorage.getItem(LIST_KEY) ?? ALL, () => ALL);
  return <Link href={href} className="link back"><ArrowLeft size={16} strokeWidth={1.5} aria-hidden />All venues</Link>;
}
