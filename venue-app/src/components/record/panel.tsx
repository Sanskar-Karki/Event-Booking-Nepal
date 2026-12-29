"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Button } from "@/ui/button";
import { Sheet } from "@/ui/overlay";
import { api } from "@/lib/api";
import { formatBS, rs } from "@/lib/format";
import type { EventFull, EventRow, Supplier, Account } from "@/lib/types";
import { useQueryClient } from "@tanstack/react-query";
import { useSession } from "../session";
import { clearToasts, toast } from "../Toaster";
import type { Shift } from "@/shared/slots";

// Everything that slides in from the right: recording something new, and looking at one transaction or bill.

export interface Preset {
  event?: EventRow | EventFull;
  supplier?: Supplier | { id: number; name: string };
  account?: Account;
  billIds?: number[];
  moneyId?: number;
  taxKind?: "vat" | "tds";
  /** A new booking started from the calendar */
  date?: string;
  hallId?: number;
  shift?: Shift;
  /** An amount to start with, in paisa */
  amount?: number;
}
export type Flow =
  | "collect" | "expense" | "bill" | "pay" | "transfer" | "count" | "tax" | "journal"
  | "event" | "hold" | "release" | "complete" | "undo" | "charge" | "credit" | "refund" | "cancel" | "keep" | "writeoff" | "reinstate"
  | "supplier" | "account" | "opening";
export interface Posted {
  id: number | null;
  number: string | null;
}

type View = { kind: "flow"; flow: Flow; preset: Preset; key: number } | { kind: "entry"; id: number } | { kind: "bill"; id: number } | { kind: "day"; day: string };
interface Panel {
  record: (flow: Flow, preset?: Preset) => void;
  entry: (id: number) => void;
  bill: (id: number) => void;
  /** Every hall on one day */
  day: (day: string) => void;
  /** Closes at once: the work is saved, or the person is going to another page */
  close: () => void;
  /** What Close and Escape do: asks first when something typed would be lost */
  leave: () => void;
  /** What was typed is saved, or was given up, and the panel stays open */
  settled: () => void;
  /** Closes the panel and confirms, with a way back. `page` is where something without a transaction can be opened. */
  done: (text: string, p?: Posted | null, undo?: boolean, page?: string) => void;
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
const DayView = dynamic(() => import("./day").then((m) => m.DayView));

let opened = 0;
export function PanelProvider({ children }: { children: React.ReactNode }) {
  const [view, setView] = useState<View | null>(null);
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const typed = useRef(false);
  /** The field being filled in when the question came up */
  const field = useRef<HTMLElement | null>(null);
  const qc = useQueryClient();
  const router = useRouter();
  const { can, plan } = useSession();

  const settled = useCallback(() => {
    typed.current = false;
    field.current = null;
    setAsking(false);
  }, []);
  const show = useCallback((v: View) => {
    settled();
    // where the panel covers the messages, an old one would show from under it
    if (window.matchMedia("(max-width: 1199px)").matches) clearToasts();
    setView(v);
    setOpen(true);
  }, [settled]);
  const close = useCallback(() => {
    settled();
    setOpen(false);
  }, [settled]);
  const stay = useCallback(() => setAsking(false), []);
  const leave = useCallback(() => {
    if (asking) return stay();
    if (!typed.current) return close();
    field.current = document.activeElement as HTMLElement | null;
    setAsking(true);
  }, [asking, close, stay]);
  const shut = useCallback(() => {
    settled();
    setOpen(false);
    setView(null);
  }, [settled]);
  const entry = useCallback((id: number) => show({ kind: "entry", id }), [show]);

  const done = useCallback(
    (text: string, p?: Posted | null, undo = true, page?: string) => {
      close();
      const { id, number } = p ?? {};
      const actions = [];
      if (page) actions.push({ label: "Open", run: () => router.push(page) });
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
    [can, close, entry, qc, router],
  );

  const value = useMemo<Panel>(
    () => ({
      // a form that cannot be saved is not opened in the first place
      record: (flow, preset = {}) => (plan.open ? show({ kind: "flow", flow, preset, key: ++opened }) : void toast("Nothing new can be saved", { bad: true, detail: plan.paused ? "This venue is paused" : `The ${plan.kind === "trial" ? "trial" : "paid time"} ended on ${formatBS(plan.until!)}` })),
      entry, bill: (id) => show({ kind: "bill", id }),
      day: (day) => show({ kind: "day", day }),
      close,
      leave,
      settled,
      done,
    }),
    [close, done, entry, leave, plan, settled, show],
  );
  useEffect(() => {
    if (!asking) field.current?.focus();
  }, [asking]);
  useEffect(() => {
    // the browser's Back closes a panel with nothing in it; closing the tab on a half-filled one asks first
    const back = () => {
      if (!typed.current) close();
    };
    const unload = (e: BeforeUnloadEvent) => {
      if (typed.current) e.preventDefault();
    };
    window.addEventListener("popstate", back);
    window.addEventListener("beforeunload", unload);
    return () => {
      window.removeEventListener("popstate", back);
      window.removeEventListener("beforeunload", unload);
    };
  }, [close]);
  useEffect(() => {
    // get the forms ready while nothing is happening, so the first press is instant
    const h = setTimeout(() => void Promise.all([import("./flows"), import("./entry"), import("./day")]), 800);
    return () => clearTimeout(h);
  }, []);

  return (
    <Ctx.Provider value={value}>
      {children}
      <Sheet open={open} onLeave={leave} onShut={shut} labelledBy="panel-title">
        <div className="sheet-body" inert={asking} onInput={() => (typed.current = true)}>
          {view?.kind === "flow" && <Flows key={view.key} flow={view.flow} preset={view.preset} />}
          {view?.kind === "entry" && <EntryView key={`e${view.id}`} id={view.id} />}
          {view?.kind === "bill" && <BillView key={`b${view.id}`} id={view.id} />}
          {view?.kind === "day" && <DayView key={view.day} day={view.day} />}
        </div>
        {asking && (
          <div className="sheet-ask" onClick={(e) => e.target === e.currentTarget && stay()}>
            <div role="alertdialog" aria-labelledby="ask-title" aria-describedby="ask-text" className="sheet-ask-box">
              <h2 id="ask-title" className="h3">Close without saving?</h2>
              <p id="ask-text" className="text-sm muted">What you have filled in will be lost</p>
              <div className="sheet-ask-actions">
                <Button size="lg" onClick={close}>Close without saving</Button>
                <Button size="lg" variant="primary" autoFocus onClick={stay}>Go back</Button>
              </div>
            </div>
          </div>
        )}
      </Sheet>
    </Ctx.Provider>
  );
}

export const saved = (what: string, amount: number) => `${what} ${rs(amount)} saved`;
