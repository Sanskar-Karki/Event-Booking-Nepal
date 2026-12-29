"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Banknote, CalendarDays, ChevronLeft, ChevronRight, Eye, EyeOff, Landmark, Lock, Plus, Smartphone } from "lucide-react";
import { useGet } from "@/lib/api";
import { formatAD, formatBS, rs } from "@/lib/format";
import { fullDays } from "@/lib/register";
import type { Account, CalendarData, EventPage, EventRow, Period, Supplier } from "@/lib/types";
import { addDays, adSpan, BS_MONTHS, bsMonthDays, bsToISO, fromISO, LAST_DAY, nextBSMonth, prevBSMonth, toBS, todayNepal } from "@/shared/dates";
import { latinDigits } from "@/shared/digits";
import { amt, inWords, parseMoney } from "@/shared/money";
import { PROFILE_LABEL, type AccountProfile } from "@/shared/types";
import { Button, IconButton } from "@/ui/button";
import { Combobox } from "@/ui/combobox";
import { useEarly } from "@/ui/early";
import { Popover } from "@/ui/overlay";
import { Day } from "./kit";
import { useAccounts, useMe, useMoneyAccounts, useSession, useVenue } from "./session";

/**
 * Label above, problem below. Labels stay readable while typing, unlike floating ones.
 * `hint` is a few words beside the label, such as an amount. `help` is a sentence, and goes under the box.
 * `quiet`: the page already says what the box is for, so its label is only read out.
 */
export function Field({ label, hint, help, error, optional, children, htmlFor, className, quiet }: { label: string; hint?: React.ReactNode; help?: React.ReactNode; error?: string; optional?: boolean; children: React.ReactNode; htmlFor?: string; className?: string; quiet?: boolean }) {
  // without one box to point at (a row of choices), the words are a heading, not a <label>
  const Name = htmlFor ? "label" : "span";
  return (
    <div className={`field ${className ?? ""}`}>
      {(label || hint) && (
        <div className={quiet ? "sr-only" : "field-head"}>
          <Name htmlFor={htmlFor} id={htmlFor ? `${htmlFor}-label` : undefined} className="field-label">
            {label}
            {optional && <span className="field-optional"> optional</span>}
          </Name>
          {hint && <span className="field-hint">{hint}</span>}
        </div>
      )}
      {children}
      {help && !error && (
        <div id={htmlFor ? `${htmlFor}-help` : undefined} className="field-help">
          {help}
        </div>
      )}
      {error && (
        <div id={htmlFor ? `${htmlFor}-help` : undefined} role="alert" className="field-error">
          {error}
        </div>
      )}
    </div>
  );
}

/** One line of text, or a few with `multiline`. A password gets an eye to read it back: most are typed on a phone, or for somebody else. */
export function TextInput({ id: given, label, value, onChange, placeholder, error, optional, hint, help, autoFocus, multiline, type = "text", inputMode, autoComplete, className }: { id?: string; autoComplete?: string; label: string; value: string; onChange: (v: string) => void; placeholder?: string; error?: string; optional?: boolean; hint?: React.ReactNode; help?: React.ReactNode; autoFocus?: boolean; multiline?: boolean; type?: string; inputMode?: "numeric" | "decimal"; className?: string }) {
  const own = useId();
  const id = given ?? own;
  const [seen, setSeen] = useState(false);
  const box = useEarly<HTMLInputElement & HTMLTextAreaElement>(value, onChange);
  const secret = type === "password";
  const common = { ref: box, id, className: "input", value, placeholder, autoFocus, inputMode, "data-autofocus": autoFocus || undefined, autoComplete, "aria-invalid": !!error || undefined, "aria-describedby": help || error ? `${id}-help` : undefined };
  return (
    <Field label={label} htmlFor={id} error={error} optional={optional} hint={hint} help={help} className={className}>
      {multiline ? (
        <textarea {...common} rows={2} onChange={(e) => onChange(e.target.value)} />
      ) : secret ? (
        <div className="input-secret">
          <input {...common} type={seen ? "text" : "password"} autoCapitalize="none" autoCorrect="off" onChange={(e) => onChange(e.target.value)} />
          <IconButton small label={seen ? "Hide password" : "Show password"} onClick={() => setSeen(!seen)}>
            {seen ? <EyeOff size={17} /> : <Eye size={17} />}
          </IconButton>
        </div>
      ) : (
        <input {...common} type={type} onChange={(e) => onChange(e.target.value)} />
      )}
    </Field>
  );
}

/**
 * After a refused save the cursor goes to the first box with a problem, with the reason under it in view.
 * Takes the server's `error`, and a number that goes up each time Save is pressed with something still missing.
 */
export function useRefused(error: unknown, asked = 0) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!error && !asked) return;
    const box = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    box?.focus({ preventScroll: true });
    box?.closest(".field")?.scrollIntoView({ block: "nearest" });
  }, [error, asked]);
  return form;
}

/** Small press-to-fill buttons under a field */
export function Quick({ options }: { options: { label: string; run: () => void; on?: boolean }[] }) {
  return (
    <div className="quick">
      {options.map((o) => (
        <button key={o.label} type="button" className="quick-btn" aria-pressed={!!o.on} onClick={o.run}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Arrow keys inside a group of radio buttons, as the browser does for its own */
export function moveRadio(e: React.KeyboardEvent<HTMLElement>) {
  const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
  if (!step) return;
  const all = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("[role=radio]:not(:disabled)")];
  const at = all.indexOf(document.activeElement as HTMLButtonElement);
  if (at < 0) return;
  e.preventDefault();
  const next = all[(at + step + all.length) % all.length];
  next.focus();
  next.click();
}

/** One answer out of a few. `chips` wraps onto more lines; otherwise the answers share one bar. */
export function Choice<T extends string | number>({ label, value, onChange, options, chips, error, hint, help, quiet }: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode }[]; chips?: boolean; error?: string; hint?: React.ReactNode; help?: React.ReactNode; quiet?: boolean }) {
  const known = options.some((o) => o.value === value);
  return (
    <Field label={label} error={error} hint={hint} help={help} quiet={quiet}>
      <div role="radiogroup" aria-label={label} className={chips ? "quick is-choice" : "segmented"} onKeyDown={moveRadio}>
        {options.map((o, i) => (
          <button key={o.value} type="button" role="radio" aria-checked={o.value === value} tabIndex={o.value === value || (!known && i === 0) ? 0 : -1} className={chips ? "quick-btn" : undefined} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </Field>
  );
}

// ---------- amount ----------

const group = (s: string) => {
  const m = s.match(/^(\d*)(\.\d{0,2})?/)!;
  const whole = m[1].replace(/^0+(?=\d)/, "");
  return (whole ? Number(whole).toLocaleString("en-IN") : "") + (m[2] ?? "");
};
const show = (v: number | null) => (v === null ? "" : amt(v));

/**
 * Groups digits the Nepali way while typing (1,20,000), reads the amount back in words so a missing zero is
 * obvious, and works out small sums: 450*12 or 1200+350.
 */
export function AmountInput({ value, onChange, big, autoFocus, error, id, ariaLabel, placeholder = "0", words = true, unit }: { value: number | null; onChange: (v: number | null) => void; big?: boolean; autoFocus?: boolean; error?: boolean; id?: string; ariaLabel?: string; placeholder?: string; words?: boolean; /** "a plate" */ unit?: string }) {
  const [text, setText] = useState(show(value));
  const [seen, setSeen] = useState(value);
  const ref = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  if (value !== seen) {
    // filled in from outside, for example by a quick button
    setSeen(value);
    if (parseMoney(text) !== value) setText(show(value));
  }
  useLayoutEffect(() => {
    if (caret.current === null || !ref.current) return;
    let left = caret.current;
    let i = 0;
    for (; i < text.length && left > 0; i++) if (text[i] !== ",") left--;
    ref.current.setSelectionRange(i, i);
    caret.current = null;
  }, [text]);
  const sum = /\d[+\-*/]/.test(text);
  const set = (raw: string, at: number | null) => {
    const clean = latinDigits(raw).replace(/[^\d.+\-*/, ]/g, "").replace(/\s/g, "");
    const plain = clean.replace(/,/g, "");
    const simple = /^\d*\.?\d*$/.test(plain);
    if (at !== null) caret.current = raw.slice(0, at).replace(/[,\s]/g, "").length;
    setText(simple ? group(plain) : plain);
    const v = plain ? parseMoney(plain) : null;
    setSeen(v);
    onChange(v);
  };
  const settle = () => sum && value !== null && setText(show(value));
  return (
    <div>
      <div className="input-affix">
        <input
          ref={ref}
          id={id}
          className={`input num${big ? " input-big" : ""}`}
          value={text}
          aria-invalid={error || undefined}
          aria-label={ariaLabel}
          autoFocus={autoFocus}
          data-autofocus={autoFocus || undefined}
          placeholder={placeholder}
          inputMode="decimal"
          autoComplete="off"
          onChange={(e) => set(e.target.value, e.target.selectionStart)}
          onBlur={settle}
          onKeyDown={(e) => {
            if (e.key === "Enter" && sum) {
              e.preventDefault();
              settle();
            }
          }}
        />
        <span className={`affix${big ? " affix-big" : ""}`}>Rs</span>
        {unit && <span className="affix-end">{unit}</span>}
      </div>
      {words && (big || sum || !!value) && (
        <div aria-live="polite" className={`field-words num${text ? "" : " is-tip"}`}>
          {!text ? "Sums work too, like 450*12" : sum && value !== null ? `= ${rs(value)}` : value && value >= 100_000 ? inWords(value) : ""}
        </div>
      )}
    </div>
  );
}

// ---------- date ----------

/** For a booking: the calendar then shows wedding dates, and days with no hall left for this time */
export interface ForBooking {
  shift: string;
  /** The booking being changed, which is not in its own way */
  except?: number;
}

export function DateInput({ label, value, onChange, min, max, quick = "past", error, className, hint, help, booking, quiet }: { label: string; value: string; onChange: (iso: string) => void; min?: string; max?: string | null; quick?: "past" | "none"; error?: string; className?: string; hint?: React.ReactNode; help?: React.ReactNode; booking?: ForBooking; quiet?: boolean }) {
  const me = useMe();
  const today = me?.today ?? todayNepal();
  const { venue } = useVenue();
  const [el, setEl] = useState<HTMLElement | null>(null);
  const id = useId();
  const top = max === undefined ? today : (max ?? LAST_DAY);
  const low = min ?? venue?.books_open_date;
  return (
    <Field label={label} htmlFor={id} error={error} hint={hint} help={help} className={className} quiet={quiet}>
      <button
        type="button"
        id={id}
        className="input input-button"
        aria-haspopup="dialog"
        aria-expanded={!!el}
        data-invalid={!!error || undefined}
        // the label and the chosen date are read together
        aria-labelledby={`${id}-label ${id}`}
        onClick={(e) => setEl(el ? null : e.currentTarget)}
      >
        <CalendarDays size={16} className="faint" aria-hidden />
        <span className="grow">{value ? formatBS(value) : "Choose a date"}</span>
        {value && <span className="text-xs muted nowrap">{value === today ? "Today" : value === addDays(today, -1) ? "Yesterday" : value === addDays(today, 1) ? "Tomorrow" : formatAD(value)}</span>}
      </button>
      <Popover anchor={el} open={!!el} onClose={() => setEl(null)}>
        <Calendar
          value={value}
          min={low}
          max={top}
          showLocks={quick === "past" && !!me?.can.includes("events.view")}
          booking={booking}
          today={today}
          onPick={(d) => {
            onChange(d);
            el?.focus();
            setEl(null);
          }}
          shortcuts={quick === "past"}
        />
      </Popover>
    </Field>
  );
}

function Calendar({ value, min, max, onPick, today, shortcuts, showLocks, booking }: { value: string; min?: string; max?: string; onPick: (iso: string) => void; today: string; shortcuts: boolean; showLocks: boolean; booking?: ForBooking }) {
  const start = toBS(value || (min && min > today ? min : today));
  const [[y, m], setMonth] = useState<[number, number]>([start.year, start.month]);
  const periods = useGet<Period[]>(showLocks ? "/periods" : null, { staleTime: 60_000 }).data;
  const first = bsToISO(y, m, 1);
  const lead = fromISO(first).getDay();
  const days = bsMonthDays(y, m);
  const last = addDays(first, days - 1);
  const locked = periods?.find((p) => p.key === `${y}-${String(m).padStart(2, "0")}`)?.status === "closed";
  const register = useGet<CalendarData>(booking ? `/calendar?from=${first}&to=${last}` : null).data;
  const wedding = new Set(register?.days.filter((d) => d.wedding).map((d) => d.day));
  const full = register && booking ? fullDays(register, Array.from({ length: days }, (_, i) => addDays(first, i)), booking.shift, booking.except) : new Set<string>();
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    grid.current?.querySelector<HTMLButtonElement>("[aria-pressed=true], .is-today")?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="cal" role="dialog" aria-label="Choose a date">
      <div className="cal-head">
        <div className="grow" style={{ paddingLeft: 4 }}>
          <div className="h5">
            {BS_MONTHS[m - 1]} {y}
          </div>
          <div className="caption">
            {adSpan(first, last)}
          </div>
        </div>
        <IconButton small label="Previous month" disabled={!!min && first <= min} onClick={() => setMonth(prevBSMonth(y, m))}>
          <ChevronLeft size={18} />
        </IconButton>
        <IconButton small label="Next month" disabled={!!max && last >= max} onClick={() => setMonth(nextBSMonth(y, m))}>
          <ChevronRight size={18} />
        </IconButton>
      </div>
      {locked && (
        <div className="flex items-center gap-6 caption" style={{ padding: "0 4px 8px" }}>
          <Lock size={13} /> This month is closed
        </div>
      )}
      <div ref={grid} className="cal-grid">
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
          <span key={i} className={`cal-dow${i === 6 ? " is-sat" : ""}`}>
            {d}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`x${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const iso = addDays(first, i);
          const off = (!!min && iso < min) || (!!max && iso > max) || locked;
          const on = iso === value;
          return (
            <button key={iso} type="button" aria-pressed={on} disabled={off} onClick={() => onPick(iso)} className={`cal-day${iso === today && !on ? " is-today" : ""}${wedding.has(iso) ? " is-wedding" : ""}${full.has(iso) ? " is-full" : ""}`}>
              <span className="sr-only">{formatBS(iso)}, {formatAD(iso)}{wedding.has(iso) && ", wedding date"}{full.has(iso) && ", no hall free"}</span>
              <span className="num" aria-hidden>{i + 1}</span>
              <span className="ad num" aria-hidden>{fromISO(iso).getDate()}</span>
            </button>
          );
        })}
      </div>
      {(wedding.size > 0 || full.size > 0) && (
        <div className="cal-key">
          {wedding.size > 0 && <span><i /> Wedding date</span>}
          {full.size > 0 && <span><s>15</s> No hall free</span>}
        </div>
      )}
      {shortcuts && (
        <div className="flex gap-8 mt-8">
          <Button size="sm" block onClick={() => onPick(today)}>
            Today
          </Button>
          <Button size="sm" block onClick={() => onPick(addDays(today, -1))}>
            Yesterday
          </Button>
        </div>
      )}
    </div>
  );
}

// ---------- where the money is ----------

export const moneyIcon = (a: { name: string; profile: string }) => (a.profile === "Cash" ? Banknote : /esewa|khalti|wallet|ime/i.test(a.name) ? Smartphone : Landmark);

/** Every cash box, bank and wallet as a button with what is in it. One press, no dropdown. */
export function MoneyPicker({ label, value, onChange, error, exclude, only, needs }: { label: string; value: number | null; onChange: (id: number) => void; error?: string; exclude?: number | null; only?: "Cash"; needs?: number }) {
  const accounts = useMoneyAccounts().filter((a) => a.id !== exclude && (!only || a.profile === only));
  const chosen = accounts.find((a) => a.id === value);
  const short = !!needs && chosen && chosen.balance !== undefined && chosen.profile === "Cash" && chosen.balance < needs;
  return (
    <Field label={label} error={error}>
      <div role="radiogroup" aria-label={label} className="money-grid" onKeyDown={moveRadio}>
        {accounts.map((a, i) => {
          const Icon = moneyIcon(a);
          return (
            <button key={a.id} type="button" role="radio" aria-checked={a.id === value} tabIndex={a.id === value || (!chosen && i === 0) ? 0 : -1} className="money-opt" onClick={() => onChange(a.id)}>
              <Icon size={17} strokeWidth={1.75} />
              <span className="grow">
                <span className="money-name truncate" title={a.name}>
                  {a.name}
                </span>
                {a.balance !== undefined && (
                  <span className="money-bal num truncate">
                    {rs(a.balance)}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
      {short && (
        <div className="warn">
          {chosen.name} holds only {rs(chosen.balance)}. You can still save, but check this is the right box.
        </div>
      )}
    </Field>
  );
}

/** The first cash box or the one last used, so most entries need no choice at all */
export function useDefaultMoney(kind: "in" | "out"): [number | null, (id: number) => void] {
  const list = useMoneyAccounts();
  const { tenantId } = useSession();
  const key = `mandap-last-${kind}-${tenantId}`;
  const [picked, setPicked] = useState<number | null>(null);
  const remembered = useMemo(() => (typeof window === "undefined" ? 0 : Number(window.localStorage.getItem(key))), [key]);
  const value = picked ?? list.find((a) => a.id === remembered)?.id ?? list[0]?.id ?? null;
  return [
    value,
    (id) => {
      setPicked(id);
      try {
        window.localStorage.setItem(key, String(id));
      } catch {
        // private window: simply not remembered
      }
    },
  ];
}

// ---------- pickers ----------

const PROFILE_ORDER: AccountProfile[] = ["Credit Purchase Expense", "Operating Expense", "Other Expense", "Inventory / Purchases", "Other Asset", "Cash", "Bank / Wallet", "Customer Receivable", "Tax Receivable", "Customer Advance", "Supplier Payable", "Tax Payable", "Other Liability", "Owner's Equity", "Event Income", "Other Income"];

export function AccountPicker({ label, value, onChange, profiles, error, ariaLabel, placeholder = "Choose" }: { label?: string; value: number | null; onChange: (id: number | null) => void; profiles?: AccountProfile[]; error?: string; ariaLabel?: string; placeholder?: string }) {
  const id = useId();
  const all = useAccounts();
  const options = useMemo(() => all.filter((a) => a.status === "active" && (!profiles || profiles.includes(a.profile))).sort((a, b) => PROFILE_ORDER.indexOf(a.profile) - PROFILE_ORDER.indexOf(b.profile) || a.code.localeCompare(b.code)), [all, profiles]);
  const input = (
    <Combobox<Account>
      id={id}
      options={options}
      value={options.find((a) => a.id === value) ?? null}
      onChange={(a) => onChange(a?.id ?? null)}
      getLabel={(a) => a.name}
      getKey={(a) => a.id}
      groupBy={(a) => PROFILE_LABEL[a.profile]}
      filter={(o, q) => (q ? o.filter((a) => `${a.code} ${a.name} ${a.description}`.toLowerCase().includes(q.toLowerCase())) : o)}
      renderOption={(a) => (
        <span className="grow">
          <span className="text-sm block">
            {a.name}
          </span>
          <span className="caption block">
            {a.description}
          </span>
        </span>
      )}
      placeholder={placeholder}
      invalid={!!error}
      ariaLabel={ariaLabel}
    />
  );
  return label ? (
    <Field label={label} htmlFor={id} error={error}>
      {input}
    </Field>
  ) : (
    input
  );
}

export interface SupplierChoice {
  id?: number;
  name: string;
}
export function SupplierPicker({ value, onChange, error, allowNew, dueFirst }: { value: SupplierChoice | null; onChange: (s: SupplierChoice | null) => void; error?: string; allowNew?: boolean; dueFirst?: boolean }) {
  const id = useId();
  const { data = [] } = useGet<Supplier[]>("/suppliers");
  type O = Supplier | { id: 0; name: string; fresh: true };
  const options: O[] = dueFirst ? data.filter((s) => s.due > 0) : data;
  return (
    <Field label="Supplier" htmlFor={id} error={error}>
      <Combobox<O>
        id={id}
        options={options}
        value={value ? (options.find((s) => (value.id ? s.id === value.id : false)) ?? { id: 0, name: value.name, fresh: true }) : null}
        onChange={(s) => onChange(s ? { id: s.id || undefined, name: s.name } : null)}
        getLabel={(s) => s.name}
        getKey={(s) => `${s.id}-${s.name}`}
        filter={(o, typed) => {
          const q = typed.toLowerCase();
          const hits = o.filter((x) => x.name.toLowerCase().includes(q) || ("phone" in x && x.phone.includes(q)));
          if (allowNew && q.length > 1 && !o.some((x) => x.name.toLowerCase() === q)) hits.push({ id: 0, name: typed, fresh: true });
          return hits;
        }}
        noOptions={allowNew ? "Type a name to add a supplier" : dueFirst ? "No supplier is waiting for payment" : "No suppliers"}
        renderOption={(s) =>
          "fresh" in s ? (
            <>
              <Plus size={15} /> Add “{s.name}”
            </>
          ) : (
            <>
              <span className="grow truncate">{s.name}</span>
              {s.due > 0 && <span className="num text-xs muted">{rs(s.due)} to pay</span>}
            </>
          )
        }
        placeholder={allowNew ? "Search or type a new name" : "Search"}
        invalid={!!error}
        autoFocus={!value}
      />
    </Field>
  );
}

/** forCosts: an optional "which event was this bought for", offering coming and just-finished events */
export function EventPicker({ value, onChange, error, forCosts }: { value: EventRow | null; onChange: (e: EventRow | null) => void; error?: string; forCosts?: boolean }) {
  const id = useId();
  const [q, setQ] = useState(value?.customer_name ?? "");
  const slow = useSlow(q, 180);
  const typed = slow.length > 1 && slow !== value?.customer_name;
  const open = useGet<EventPage>("/events?view=upcoming").data?.rows;
  const owing = useGet<EventPage>(forCosts ? null : "/events?view=owing").data?.rows;
  const finished = useGet<EventPage>(forCosts ? "/events?view=completed" : null).data?.rows;
  const found = useGet<EventPage>(typed ? `/events?q=${encodeURIComponent(slow)}` : null).data?.rows;
  const options = useMemo(() => {
    if (typed) {
      const group = (e: EventRow) => (e.status !== "completed" ? "Coming up" : e.receivable > 0 && !forCosts ? "Still owe after their event" : "Finished");
      return ["Still owe after their event", "Coming up", "Finished"].flatMap((g) => (found ?? []).filter((e) => e.status !== "cancelled" && group(e) === g).map((e) => ({ e, g })));
    }
    if (forCosts) return [...(open ?? []).slice(0, 8).map((e) => ({ e, g: "Coming up" })), ...(finished ?? []).slice(0, 8).map((e) => ({ e, g: "Just finished" }))];
    return [...(owing ?? []).map((e) => ({ e, g: "Still owe after their event" })), ...(open ?? []).map((e) => ({ e, g: "Coming up" }))];
  }, [typed, found, open, owing, finished, forCosts]);
  return (
    <Field label={forCosts ? "For an event" : "Customer or booking"} htmlFor={id} error={error} optional={forCosts} help={forCosts ? "It then counts in that event's profit" : undefined}>
      <Combobox
        id={id}
        options={options}
        value={value ? { e: value, g: "" } : null}
        onChange={(o) => onChange(o?.e ?? null)}
        inputValue={q}
        onInputChange={setQ}
        filter={(o) => o}
        groupBy={(o) => o.g}
        getLabel={(o) => o.e.customer_name}
        getKey={(o) => `${o.g}${o.e.id}`}
        noOptions="No booking found"
        renderOption={({ e }) => {
          const left = e.status === "completed" ? e.receivable : e.total - e.advances;
          return (
            <>
              <span className="grow">
                <span className="text-sm truncate">{e.customer_name}</span>
                <span className="caption truncate">
                  {e.event_type}&nbsp;· <Day date={e.event_date} />&nbsp;· <span className="nowrap">{e.booking_ref}</span>
                </span>
              </span>
              {!forCosts && <span className="num text-xs muted">{left > 0 ? `${rs(left)} left` : "Paid"}</span>}
            </>
          );
        }}
        placeholder="Name, phone or booking"
        invalid={!!error}
        autoFocus={!value && !forCosts}
      />
    </Field>
  );
}

/** The value after typing pauses */
export function useSlow<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const h = setTimeout(() => setV(value), ms);
    return () => clearTimeout(h);
  }, [value, ms]);
  return v;
}

export function Switchy({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="switch" onClick={() => onChange(!on)}>
      <span className="switch-track" />
      <span>
        <span className="text-sm strong block">
          {label}
        </span>
        {hint && <span className="caption">{hint}</span>}
      </span>
    </button>
  );
}

/** Words shown on hover. Uses the browser's own tooltip. */
export function Hint({ title, children }: { title: string; children: React.ReactElement }) {
  return (
    <span title={title} style={{ display: "inline-flex" }}>
      {children}
    </span>
  );
}
