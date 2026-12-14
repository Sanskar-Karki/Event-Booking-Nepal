"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { isCity } from "@/lib/venues";

export const CITY_KEY = "sewa-city";

/** Current city: the URL wins, then this session's earlier choice, else the whole valley. */
export function useCity(): string {
  const sp = useSearchParams();
  const [stored, setStored] = useState<string | null>(null);
  useEffect(() => { setStored(sessionStorage.getItem(CITY_KEY)); }, [sp]);
  const p = sp.get("city");
  if (isCity(p) || p === "all") return p;
  return stored && (isCity(stored) || stored === "all") ? stored : "all";
}
