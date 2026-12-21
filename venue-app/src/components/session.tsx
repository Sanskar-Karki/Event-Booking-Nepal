"use client";

import { createContext, useContext, useMemo } from "react";
import { useGet } from "@/lib/api";
import type { Account, Me, MoneyAccount, VenueInfo } from "@/lib/types";
import type { Permission } from "@/shared/permissions";

const Ctx = createContext<Me | null>(null);
export function SessionProvider({ me, children }: { me: Me; children: React.ReactNode }) {
  return <Ctx.Provider value={me}>{children}</Ctx.Provider>;
}

/** Who is signed in, at which venue, and what they may do. The server checks every request again. */
export function useSession() {
  const me = useContext(Ctx);
  if (!me) throw new Error("useSession outside SessionProvider");
  return useMemo(() => ({ ...me, can: (p: Permission) => me.can.includes(p), venue: me.venues.find((v) => v.id === me.tenantId)! }), [me]);
}

export function useVenue() {
  const { data } = useGet<VenueInfo>("/venue", { staleTime: 300_000 });
  return { venue: data?.venue, rates: (data?.taxRates ?? []).filter((r) => r.active), vatRate: data?.venue.vat_registered ? (data.taxRates.find((r) => r.kind === "vat" && r.is_default && r.active) ?? null) : null };
}
const NONE: Account[] = [];
const NOMONEY: MoneyAccount[] = [];
export const useAccounts = () => useGet<Account[]>("/accounts").data ?? NONE;
export const useMoneyAccounts = () => useGet<MoneyAccount[]>("/money-accounts").data ?? NOMONEY;
