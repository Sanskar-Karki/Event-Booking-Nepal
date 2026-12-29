"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { api, atVenue, useGet } from "@/lib/api";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/overlay";
import type { Account, Me, MoneyAccount, VenueInfo } from "@/lib/types";
import type { Permission } from "@/shared/permissions";

const Ctx = createContext<Me | null>(null);
export function SessionProvider({ me, children }: { me: Me; children: React.ReactNode }) {
  const [moved, setMoved] = useState(false);
  // before the first request of any page inside
  useState(() => void (typeof window !== "undefined" && atVenue(me.tenantId, () => setMoved(true))));
  useEffect(() => atVenue(me.tenantId, () => setMoved(true)), [me.tenantId]);
  return (
    <Ctx.Provider value={me}>
      {children}
      {moved && <VenueMoved name={me.venues.find((v) => v.id === me.tenantId)!.name} back={() => api("/session/switch-venue", { method: "POST", body: { tenantId: me.tenantId } })} />}
    </Ctx.Provider>
  );
}

/** Another venue was opened in a second tab. This page still shows the first one, so it must not go on as if nothing happened. */
function VenueMoved({ name, back }: { name: string; back: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  const go = async (stay: boolean) => {
    setBusy(true);
    if (stay) await back().catch(() => {});
    if (stay) window.location.reload();
    else window.location.assign("/");
  };
  return (
    <Dialog open busy onClose={() => {}} labelledBy="moved-title">
      <div className="dialog-body">
        <div>
          <h2 id="moved-title" className="h3">Another venue is open now</h2>
          <p className="text-sm muted mt-4">You changed to another venue in a second tab. This page still shows {name}, and nothing was saved here since then.</p>
        </div>
        <div className="dialog-actions is-even">
          <Button disabled={busy} onClick={() => void go(false)}>Open the other one</Button>
          <Button variant="primary" disabled={busy} data-autofocus onClick={() => void go(true)}>Stay at this one</Button>
        </div>
      </div>
    </Dialog>
  );
}

/** Who is signed in, at which venue, and what they may do. The server checks every request again. */
export function useSession() {
  const me = useContext(Ctx);
  if (!me) throw new Error("useSession outside SessionProvider");
  return useMemo(() => ({ ...me, can: (p: Permission) => me.can.includes(p), venue: me.venues.find((v) => v.id === me.tenantId)! }), [me]);
}

/** The same for parts that are also used on the team's pages, where no venue is open */
export const useMe = () => useContext(Ctx);

/** Outside a venue there is nothing to ask for */
export function useVenue() {
  const { data } = useGet<VenueInfo>(useContext(Ctx) ? "/venue" : null, { staleTime: 300_000 });
  return { venue: data?.venue, rates: (data?.taxRates ?? []).filter((r) => r.active), vatRate: data?.venue.vat_registered ? (data.taxRates.find((r) => r.kind === "vat" && r.is_default && r.active) ?? null) : null };
}
const NONE: Account[] = [];
const NOMONEY: MoneyAccount[] = [];
export const useAccounts = () => useGet<Account[]>("/accounts").data ?? NONE;
export const useMoneyAccounts = () => useGet<MoneyAccount[]>("/money-accounts").data ?? NOMONEY;
