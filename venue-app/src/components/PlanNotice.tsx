"use client";

import Link from "next/link";
import { formatBSShort } from "@/lib/format";
import { daysBetween, inDays } from "@/shared/dates";
import { useSession } from "./session";
import css from "./venues.module.css";

/** Days before the end from which an owner is told on every page */
const TELL = { trial: 7, paid: 14 };

/** Above every page: that the trial or the paid time is about to end, and afterwards why nothing new can be saved */
export function PlanNotice() {
  const { plan, can, today } = useSession();
  const owner = can("settings.manage");
  const left = plan.until ? daysBetween(today, plan.until) : Infinity;
  if (plan.open && (!owner || left > TELL[plan.kind])) return null;
  const what = plan.kind === "trial" ? "trial" : "paid time";
  const day = plan.until ? formatBSShort(plan.until) : "";
  const words = plan.open
    ? left === 0
      ? `Today is the last day of your ${what}`
      : `Your ${what} ends ${left === 1 ? `tomorrow, ${day}` : `on ${day}, ${inDays(left)}`}`
    : `${plan.paused ? "This venue is paused" : `The ${what} ended on ${day}`}. Everything can be read, printed and downloaded, but nothing new saved.${owner ? "" : " Ask the owner about it."}`;
  return (
    <div className={`${css.notice} no-print`} role="status">
      <p>{words}</p>
      {owner && <Link href="/settings?tab=plan">{plan.open ? "See your plan" : "How to go on"}</Link>}
    </div>
  );
}
