"use client";

import Halves from "@/components/Halves";
import { isFree, nextFree, type Slot } from "@/lib/availability";
import { bsShort } from "@/lib/dates";
import { useInBrowser } from "./useInBrowser";

/** On the picture of a venue: the day the guest asked for, or the next one that is free */
export default function FreeTag({ slug, date = "", slot = "" }: { slug: string; date?: string; slot?: Slot | "" }) {
  if (!useInBrowser()) return null;
  const time = slot || "evening";
  const day = date || nextFree(slug, time);
  if (!day) return null;
  const morning = isFree(slug, day, "morning"), evening = isFree(slug, day, "evening");
  return (
    <span className="free-tag">
      <Halves morning={!morning} evening={!evening} />
      {date ? `Free ${bsShort(day)}, ${slot || (morning && evening ? "all day" : morning ? "morning" : "evening")}` : `Next free ${time} ${bsShort(day)}`}
    </span>
  );
}
