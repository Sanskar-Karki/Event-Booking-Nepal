"use client";

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button, IconButton } from "@/ui/button";
import { ArrowRight, ChevronDown, FileText, Paperclip, X } from "lucide-react";
import { attach, useSave } from "@/lib/api";
import { rs } from "@/lib/format";
import { debitNormal } from "@/shared/types";
import { useRefused } from "../fields";
import { Note } from "../kit";
import { useAccounts, useSession } from "../session";
import { toast } from "../Toaster";
import { usePanel, type Posted } from "./panel";

/** Header, scrolling body and a Save button that never leaves the screen */
export function Frame({ title, subtitle, tools, children, footer }: { title: React.ReactNode; subtitle?: React.ReactNode; /** Small buttons beside Close */ tools?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode }) {
  const { leave } = usePanel();
  return (
    <div className="frame">
      <div className="frame-head">
        <div className="grow">
          <h2 id="panel-title" className="h3">{title}</h2>
          {subtitle && <div className="text-sm muted">{subtitle}</div>}
        </div>
        <div className="frame-tools">
          {tools}
          <IconButton small label="Close" onClick={leave}>
            <X size={18} />
          </IconButton>
        </div>
      </div>
      <div className="frame-body">{children}</div>
      {footer && <div className="frame-foot">{footer}</div>}
    </div>
  );
}

/** For `needs`: the server wants at least four letters */
export const needReason = (reason: string) => (reason.trim().length >= 4 ? null : reason.trim() ? "a longer reason" : "a reason");

/** "a, b and c" */
const listed = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);

/**
 * A form inside the frame. Enter saves; so does Ctrl+Enter from a long text box.
 * Save can always be pressed: while something in `needs` is missing, it says what instead of saving.
 */
export function Form({ title, subtitle, submit, label, saving, error, children, needs = [], danger }: { title: string; subtitle?: React.ReactNode; submit: () => void; label: string; saving: boolean; error?: { message: string } | null; children: React.ReactNode; needs?: (string | false | null | undefined)[]; danger?: boolean }) {
  const [asked, setAsked] = useState(false);
  const form = useRefused(error);
  const missing = needs.filter((n): n is string => !!n);
  const go = () => {
    if (saving) return;
    if (missing.length) setAsked(true);
    else submit();
  };
  return (
    <form
      ref={form}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        go();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) (e.preventDefault(), go());
      }}
    >
      <Frame
        title={title}
        subtitle={subtitle}
        footer={
          <>
            {asked && missing.length > 0 ? <Note bad>Still needed: {listed(missing)}</Note> : error && <Note bad className="note-server">{error.message}</Note>}
            <Button type="submit" variant={danger ? "danger" : "primary"} size="lg" block disabled={saving}>
              {saving ? "Saving…" : label}
            </Button>
          </>
        }
      >
        <div className="col gap-16">{children}</div>
      </Frame>
    </form>
  );
}

/** One part of a long form, under its own small heading */
export function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="form-part">
      <h3 className="form-part-title">{title}</h3>
      {children}
    </section>
  );
}

/**
 * The fields most people never need, out of the way until asked for. It opens by itself when one of them already
 * holds a value or has an error (pass that as `open`), so nothing is saved from a field nobody saw.
 */
export function MoreDetails({ children, open, summary }: { children: React.ReactNode; open?: boolean; summary?: string }) {
  const [shown, setShown] = useState(false);
  // once open, it stays open: clearing the last field inside must not take it away mid-typing
  if (open && !shown) setShown(true);
  if (shown || open) return <>{children}</>;
  return (
    <button type="button" className="more-details" aria-expanded={false} onClick={() => setShown(true)}>
      <ChevronDown size={14} />
      <span>More details{summary && <span className="faint"> · {summary}</span>}</span>
    </button>
  );
}

export interface PreviewLine {
  account: number | null | undefined;
  debit?: number;
  credit?: number;
}

/**
 * What saving will do, in plain words, worked out from the very entry that will be posted.
 * The debit and credit view is one press away for the accountant.
 */
export function Preview({ lines, note }: { lines: PreviewLine[]; note?: React.ReactNode }) {
  const accounts = useAccounts();
  const { can } = useSession();
  const [entry, setEntry] = useState(false);
  const [open, setOpen] = useState(false);
  const real = lines.filter((l) => (l.debit || l.credit) && l.account).map((l) => ({ ...l, a: accounts.find((a) => a.id === l.account)! })).filter((l) => l.a);
  if (!real.length) return null;
  const balances = can("books.view");
  if (!open)
    return (
      <div className="col gap-4">
        {note && <div className="caption">{note}</div>}
        <button type="button" className="more-details" aria-expanded={false} onClick={() => setOpen(true)}>
          <ChevronDown size={14} />
          What this does in the books
        </button>
      </div>
    );
  return (
    <div className="preview">
      <div className="preview-head">
        <span className="text-xs strong" style={{ padding: "4px 0" }}>What this does</span>
        {balances && (
          <Button variant="ghost" size="sm" aria-expanded={entry} onClick={() => setEntry(!entry)} end={<ChevronDown size={14} style={{ transform: entry ? "rotate(180deg)" : "none", transition: "transform 150ms var(--ease)" }} />}>
            Debit and credit
          </Button>
        )}
      </div>
      <div className="preview-lines">
        {real.map((l, i) => {
          const { label, good } = plain(l);
          const change = (l.debit ?? 0) - (l.credit ?? 0);
          const isMoney = l.a.profile === "Cash" || l.a.profile === "Bank / Wallet";
          const signed = debitNormal(l.a.category) ? change : -change;
          return (
            <div key={i} className="preview-line">
              <span className="muted truncate">{label}</span>
              <span className={`flex items-center gap-6 num shrink-0${good ? " good" : ""}`}>
                {isMoney && balances ? (
                  <>
                    <span className="ghost">{rs(l.a.balance)}</span>
                    <ArrowRight size={12} className="faint" />
                    <span>{rs(l.a.balance + change)}</span>
                  </>
                ) : (
                  <span>
                    {signed > 0 ? "+" : ""}
                    {rs(signed)}
                  </span>
                )}
              </span>
            </div>
          );
        })}
        {note && <div className="caption" style={{ paddingTop: 2 }}>{note}</div>}
      </div>
      {entry && (
        <div className="preview-entry">
          <span className="caption">Account</span>
          <span className="caption right">Debit</span>
          <span className="caption right">Credit</span>
          {real.map((l, i) => (
            <div key={i} style={{ display: "contents" }}>
              <span style={{ paddingLeft: l.credit ? 12 : 0 }}>{l.a.name}</span>
              <span className="num right">{l.debit ? rs(l.debit) : ""}</span>
              <span className="num right">{l.credit ? rs(l.credit) : ""}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function plain(l: PreviewLine & { a: { name: string; profile: string; system_key: string | null } }): { label: string; good?: boolean } {
  const up = (l.credit ?? 0) > 0;
  switch (l.a.profile) {
    case "Cash":
    case "Bank / Wallet":
      return { label: l.a.name };
    case "Customer Advance":
      return { label: up ? "Held for the customer, not income yet" : "Taken from the advance we hold" };
    case "Customer Receivable":
      return { label: up ? "Customer owes less" : "Customer owes us" };
    case "Supplier Payable":
      return { label: up ? "We owe the supplier" : "We owe the supplier less" };
    case "Tax Receivable":
      return { label: up ? "VAT credit used" : "VAT we can claim back" };
    case "Tax Payable":
      return { label: `${l.a.system_key === "tds" ? "Withheld tax" : "VAT"} owed to the tax office` };
    case "Event Income":
    case "Other Income":
      return { label: `${l.a.system_key === "income_reversal" ? "Income goes down" : "Counts as income"} · ${l.a.name}`, good: up && l.a.system_key !== "income_reversal" };
    case "Credit Purchase Expense":
    case "Operating Expense":
    case "Other Expense":
      return { label: `${up ? "Expense goes down" : "Counts as expense"} · ${l.a.name}` };
    case "Inventory / Purchases":
      return { label: "Added to stock" };
    default:
      return { label: l.a.name };
  }
}

/** Photos of the bill, uploaded once the transaction exists */
export function useFiles() {
  const [files, setFiles] = useState<File[]>([]);
  const ref = useRef<HTMLInputElement>(null);
  const upload = async (p: Posted) => {
    if (!p.id) return;
    for (const f of files) await attach(p.id, f).catch((e: Error) => toast(`${f.name} was not attached`, { detail: e.message, bad: true }));
  };
  const ui = (
    <div className="col gap-6">
      <input ref={ref} type="file" hidden multiple accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => (setFiles([...files, ...(e.target.files ?? [])]), (e.target.value = ""))} />
      {files.map((f, i) => (
        <div key={i} className="file-row">
          <FileText size={15} className="faint" />
          <span className="grow truncate">{f.name}</span>
          <IconButton small label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}>
            <X size={14} />
          </IconButton>
        </div>
      ))}
      <button type="button" className="file-add" onClick={() => ref.current?.click()}>
        <Paperclip size={15} /> {files.length ? "Add another" : "Attach a photo or PDF"}
      </button>
    </div>
  );
  return { ui, upload };
}

/** Saves a form that posts to the ledger, then runs the follow-ups and closes */
export function usePost() {
  const s = useSave();
  const panel = usePanel();
  const qc = useQueryClient();
  const post = async (path: string, body: unknown, text: string, after?: (p: Posted) => Promise<unknown>, undoable = true) => {
    const p = await s.save<Posted>("POST", path, body);
    if (!p) return null;
    if (after) {
      await after(p).catch((e: Error) => toast("Saved, but one step did not finish", { detail: e.message, bad: true }));
      void qc.invalidateQueries();
    }
    panel.done(text, p, undoable);
    return p;
  };
  return { ...s, post };
}
