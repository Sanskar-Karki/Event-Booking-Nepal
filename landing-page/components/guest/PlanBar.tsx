"use client";

import { useEffect, useState } from "react";
import { npr, type Venue } from "@/lib/venues";

/** On a phone: the price and the way to the free dates, until those are on the screen */
export default function PlanBar({ venue }: { venue: Venue }) {
  const [away, setAway] = useState(false);
  useEffect(() => {
    const plan = document.getElementById("dates");
    if (!plan) return;
    const watch = new IntersectionObserver(([e]) => setAway(e.isIntersecting), { rootMargin: "0px 0px -40% 0px" });
    watch.observe(plan);
    return () => watch.disconnect();
  }, []);
  return (
    <div className="plan-bar" inert={away}>
      <p><strong>{npr(venue.pricePerPlate)}</strong> <span className="muted">a plate</span></p>
      <a href="#dates" className="btn btn-primary">See free dates</a>
    </div>
  );
}
