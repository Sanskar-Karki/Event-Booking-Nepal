"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Sheet } from "@/ui/overlay";
import { api } from "@/lib/api";
import type { EventFull, EventRow, Supplier, Account } from "@/lib/types";
import { useQueryClient } from "@tanstack/react-query";
import { useSession } from "../session";
import { toast } from "../Toaster";
import { rs } from "@/shared/money";

// Everything that slides in from the right: recording something new, and looking at one transaction or bill.

export interface Preset {
  event?: EventRow | EventFull;
  supplier?: Supplier | { id: number; name: string };
  account?: Account;
  billIds?: number[];
  moneyId?: number;
  taxKind?: "vat" | "tds";
}
export type Flow =
  | "collect" | "expense" | "bill" | "pay" | "transfer" | "count" | "tax" | "journal"
  | "event" | "complete" | "undo" | "charge" | "credit" | "refund" | "cancel" | "keep" | "writeoff" | "reinstate"
  | "supplier" | "account" | "opening";
export interface Posted {
  id: number | null;
  number: string | null;
}

type View = { kind: "flow"; flow: Flow; preset: Preset; key: number } | { kind: "entry"; id: number } | { kind: "bill"; id: number };
interface Panel {
  record: (flow: Flow, preset?: Preset) => void;
  entry: (id: number) => void;
  bill: (id: number) => void;
  close: () => void;
  /** Closes the panel and confirms, with a way back */
  done: (text: string, p?: Posted, undo?: boolean) => void;
}
const Ctx = createContext<Panel | null>(null);
export const usePanel = () => {
  const p = useContext(Ctx);
  if (!p) throw new Error("usePanel outside PanelProvider");
  return p;
};

const Flows = dynamic(() => import("./flows").then((m) => m.FlowView));
const EntryView = dynamic(() => import("./entry").then((m) => m.EntryView));
const BillView = dynamic(() => import("./entry").then((m) => m.BillView));

let opened = 0;
export function PanelProvider({ children }: { children: React.ReactNode }) {
  const [stack, setStack] = useState<View[]>([]);
  const [open, setOpen] = useState(false);
  const typed = useRef(false);
  const qc = useQueryClient();
  const { can } = useSession();

  const show = useCallback((v: View, over: boolean) => {
    typed.current = false;
    setStack((s) => (over ? [...s, v] : [v]));
    setOpen(true);
  }, []);
  const close = useCallback(() => setOpen(false), []);
  const clear = useCallback(() => setStack([]), []);
  const entry = useCallback((id: number) => show({ kind: "entry", id }, false), [show]);

  const done = useCallback(
    (text: string, p?: Posted, undo = true) => {
      close();
      const { id, number } = p ?? {};
      const actions = [];
      if (id) {
        actions.push({ label: "View", run: () => entry(id) });
        if (undo && can("books.reverse"))
          actions.push({
            label: "Undo",
            run: () =>
              void api<Posted>(`/entries/${id}/reverse`, { method: "POST", body: { reason: "Undone right after saving" } })
                .then(async (r) => {
                  await qc.invalidateQueries();
                  toast("Undone", { detail: `${number} was reversed by ${r.number}. Both stay in the history.` });
                })
                .catch((e: Error) => toast("Could not undo", { detail: e.message, bad: true })),
          });
      }
      toast(text, { detail: number ?? undefined, actions });
    },
    [can, close, entry, qc],
  );

  const value = useMemo<Panel>(
    () => ({ record: (flow, preset = {}) => show({ kind: "flow", flow, preset, key: ++opened }, false), entry, bill: (id) => show({ kind: "bill", id }, false), close, done }),
    [close, done, entry, show],
  );
  const top = stack.at(-1);
  useEffect(() => {
    // get the forms ready while nothing is happening, so the first press is instant
    const h = setTimeout(() => void Promise.all([import("./flows"), import("./entry")]), 800);
    return () => clearTimeout(h);
  }, []);

  return (
    <Ctx.Provider value={value}>
      {children}
      {/* a stray press outside must not throw away a half-filled form */}
      <Sheet open={open} onClose={close} onClosed={clear} guard={() => typed.current} label={top?.kind === "flow" ? "Record" : "Details"}>
        <div className="sheet-body" onInput={() => (typed.current = true)}>
          {top?.kind === "flow" && <Flows key={top.key} flow={top.flow} preset={top.preset} />}
          {top?.kind === "entry" && <EntryView key={`e${top.id}`} id={top.id} />}
          {top?.kind === "bill" && <BillView key={`b${top.id}`} id={top.id} />}
        </div>
      </Sheet>
    </Ctx.Provider>
  );
}

export const saved = (what: string, amount: number) => `${what} ${rs(amount)} saved`;
