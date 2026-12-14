"use client";

import { useEffect, useState } from "react";
import { fmtDate, nextOpen } from "@/lib/availability";

/** "Next open Sat 19 Dec", worked out in the browser so the date is always current. */
export default function NextOpen({ slug, className }: { slug: string; className: string }) {
  const [d, setD] = useState("");
  useEffect(() => setD(nextOpen(slug)), [slug]);
  if (!d) return null;
  return <span className={className}><span className="dot" aria-hidden />Next open {fmtDate(d)}</span>;
}
