"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { ArrowLeft, CircleAlert, Info, Search, SearchX, type LucideIcon } from "lucide-react";
import { ApiError } from "@/lib/api";
import { formatAD, formatBS, formatBSShort, rs } from "@/lib/format";
import { amt } from "@/shared/money";
import type { EventStatus } from "@/shared/types";
import { Button } from "@/ui/button";
import { useEarly } from "@/ui/early";

// Shared building blocks, so every screen looks and behaves the same.
// Statement style: hairline borders, quiet headers, tabular figures, colour only where it means something.
// Classes are in src/ui/components.css.

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function PageTitle({ title, subtitle, action, back, adornment }: { title: React.ReactNode; subtitle?: React.ReactNode; action?: React.ReactNode; back?: { href: string; label: string }; adornment?: React.ReactNode }) {
  return (
    <div className="page-title">
      {back && (
        <Button variant="ghost" size="sm" href={back.href} icon={<ArrowLeft size={14} />} className="back-link no-print">
          {back.label}
        </Button>
      )}
      <div className="page-title-row">
        <div className="grow">
          <div className="flex items-center wrap gap-10">
            <h1 className="h1">{title}</h1>
            {adornment}
          </div>
          {subtitle && <div className="page-sub">{dots(subtitle)}</div>}
        </div>
        {action && <div className="page-actions no-print">{action}</div>}
      </div>
    </div>
  );
}

export function Section({ title, count, children, footer, action, className }: { title?: React.ReactNode; count?: React.ReactNode; children?: React.ReactNode; footer?: { href: string; label: string }; action?: React.ReactNode; className?: string }) {
  return (
    <section className={cx("card card-clip", className)}>
      {(title || action) && (
        <div className="section-head">
          <h2 className="section-title">
            {title}
            {count != null && <span className="section-count num">{count}</span>}
          </h2>
          {action && <div className="section-action">{action}</div>}
        </div>
      )}
      {children}
      {footer && (
        <Link href={footer.href} className="section-foot no-print">
          {footer.label}
        </Link>
      )}
    </section>
  );
}

/** One line inside a Section. Links when it has an href, presses when it has an onClick. */
export function Row({ children, href, onClick, className }: { children: React.ReactNode; href?: string; onClick?: () => void; className?: string }) {
  if (href)
    return (
      <Link href={href} className={cx("list-row", className)}>
        {children}
      </Link>
    );
  if (onClick)
    return (
      <button type="button" onClick={onClick} className={cx("list-row", className)}>
        {children}
      </button>
    );
  return <div className={cx("list-row", className)}>{children}</div>;
}

const NUMBER = /([A-Z]{2,4}-\d{4}-\d{3,})/;

/** Facts in one line, for when it takes two: a dot stays with the fact before it, and a number like BK-2083-0073 stays whole */
export const dots = (x: React.ReactNode) =>
  typeof x === "string"
    ? x
        .replaceAll(" · ", "\u00a0· ")
        .split(NUMBER)
        .map((part, i) => (i % 2 ? <span key={i} className="nowrap">{part}</span> : part))
    : x;

/** Two lines of text that never push the amount off the row. Words that do not fit can be read by pointing at them. */
export function Two({ top, bottom, className }: { top: React.ReactNode; bottom?: React.ReactNode; className?: string }) {
  const words = (x: React.ReactNode) => (typeof x === "string" ? x : undefined);
  return (
    <div className={cx("two", className)}>
      <div className="two-top truncate" title={words(top)}>{top}</div>
      {bottom && <div className="two-bottom truncate" title={words(bottom)}>{dots(bottom)}</div>}
    </div>
  );
}

/**
 * An amount. Red only means money that is late; everything else stays in ink.
 * `room` is for a column where some amounts have paisa (see `paisa`): whole ones keep the space, so the digits line up.
 */
export function Money({ value, plain, sign, late, muted, strong, room, className }: { value: number; plain?: boolean; sign?: boolean; late?: boolean; muted?: boolean; strong?: boolean; room?: boolean; className?: string }) {
  const text = plain ? amt(value) : rs(value);
  return <span className={cx("num", strong && "strong", late ? "late" : (muted || value === 0) && "ghost", room && value % 100 === 0 && "paisa-room", className)}>{sign && value > 0 ? `+${text}` : text}</span>;
}
/** Do any of these amounts have paisa? */
export const paisa = (...values: number[]) => values.some((v) => v % 100 !== 0);

/** BS date, with the AD date on hover */
export function Day({ date, long, ad }: { date: string; long?: boolean; ad?: boolean }) {
  return (
    <span className="nowrap" title={formatAD(date)}>
      {long ? formatBS(date) : formatBSShort(date)}
      {ad && <span className="ghost"> · {formatAD(date)}</span>}
    </span>
  );
}

/** Written-out history: an amount or a number like BK-2083-0060 stays in one piece when the line breaks */
export function Words({ text }: { text: string }) {
  return text.split(/(Rs [\d,.]*\d|[A-Z]{2,4}-\d+-\d+)/).map((t, i) => (i % 2 ? <span key={i} className="nowrap">{t}</span> : t));
}

/** A date to find a row by: the day big, the month under it */
export function DateBlock({ date, today }: { date: string; today?: string }) {
  const [day, month] = formatBSShort(date).split(/\s/);
  return (
    <span className={cx("date-block num", date === today && "is-today")} title={formatAD(date)}>
      <b>{day}</b>
      <span>{month}</span>
    </span>
  );
}

/** good: confirmed or received. bad: late money. wait: needs someone (a hollow ring). info: done. neutral: switched off. */
export type Tone = "good" | "bad" | "wait" | "info" | "neutral";

/** Coloured dot plus words, so the state never depends on colour alone */
export function Dot({ label, tone = "neutral", className }: { label: React.ReactNode; tone?: Tone; className?: string }) {
  return <span className={cx("dot", `tone-${tone}`, className)}>{label}</span>;
}
export function Tag({ label, tone }: { label: React.ReactNode; tone?: Tone }) {
  return <span className={cx("tag", tone && `has-tone tone-${tone}`)}>{label}</span>;
}

const STATUS: Record<EventStatus, { label: string; tone: Tone }> = {
  tentative: { label: "On hold", tone: "wait" },
  confirmed: { label: "Confirmed", tone: "good" },
  completed: { label: "Completed", tone: "info" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};
/** A hold is over the morning after its last day. The date is then free, although the booking is still on the list. */
export const holdOver = (e: { status: EventStatus; hold_until: string | null }, today: string) => e.status === "tentative" && !!e.hold_until && e.hold_until < today;
/** A confirmed event whose day has passed still needs to be marked completed */
export const eventState = (e: { status: EventStatus; event_date: string; hold_until: string | null }, today: string): { label: string; tone: Tone } =>
  holdOver(e, today) ? { label: "Hold ended", tone: "neutral" } : e.status !== "completed" && e.status !== "cancelled" && e.event_date < today ? { label: "To complete", tone: "wait" } : STATUS[e.status];

export function InitialsAvatar({ name, size = 32 }: { name: string; size?: number }) {
  const initials = name.split(/\s+/).filter((w) => /^\p{L}/u.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
  return (
    <span className="avatar" data-initials={initials || "?"} style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }} />
  );
}

export function PaidBar({ paid, total, width = "100%" }: { paid: number; total: number; width?: number | string }) {
  const pct = total > 0 ? Math.max(0, Math.min(100, (paid / total) * 100)) : 0;
  return (
    <div role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${Math.round(pct)}% paid`} className={cx("paidbar", pct >= 100 && "is-full")} style={{ width }}>
      <span style={{ transform: `scaleX(${pct / 100})` }} />
    </div>
  );
}

export function EmptyState({ icon: Icon, title, hint, action, flat }: { icon: LucideIcon; title: string; hint?: string; action?: React.ReactNode; flat?: boolean }) {
  return (
    <div className={cx("empty", !flat && "has-line")}>
      <div className="empty-icon">
        <Icon size={22} strokeWidth={1.75} />
      </div>
      <div className="empty-title">{title}</div>
      {hint && <div className="empty-hint">{hint}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Note({ children, className, bad }: { children: React.ReactNode; className?: string; bad?: boolean }) {
  const Icon = bad ? CircleAlert : Info;
  return (
    <div role={bad ? "alert" : undefined} className={cx("note", bad && "note-bad", className)}>
      <Icon size={15} />
      <div>{children}</div>
    </div>
  );
}

/** Grey shapes the size of what is coming, so nothing jumps when it arrives */
export function Loading({ rows = 6, title }: { rows?: number; title?: boolean }) {
  return (
    <div role="status" aria-label="Loading">
      {title && <span className="skeleton mb-24" style={{ width: 180, height: 28 }} />}
      <div className="card card-clip">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-16" style={{ padding: "12px 16px", borderTop: i ? "1px solid var(--hair)" : 0 }}>
            <div className="grow col gap-6">
              <span className="skeleton" style={{ width: `${62 - ((i * 13) % 30)}%`, height: 14 }} />
              <span className="skeleton" style={{ width: `${38 - ((i * 7) % 18)}%`, height: 11 }} />
            </div>
            <span className="skeleton" style={{ width: 90, height: 14 }} />
          </div>
        ))}
      </div>
    </div>
  );
}
/**
 * `title`: the name of the page, read out, when nothing else on it could be shown.
 * `back`: where to go when the record itself is not there; asking for it again would not help.
 */
export function Failed({ error, retry, title, back }: { error: Error; retry: () => void; title?: string; back?: { href: string; label: string } }) {
  const missing = error instanceof ApiError && error.status === 404;
  return (
    <div className="card">
      {title && <h1 className="sr-only">{title}</h1>}
      {missing ? (
        <EmptyState flat icon={SearchX} title={error.message} hint="The link may be an old one, or it belongs to another venue" action={back && <Button href={back.href}>{back.label}</Button>} />
      ) : (
        <EmptyState flat icon={CircleAlert} title="This could not be loaded" hint={error.message} action={<Button onClick={retry}>Try again</Button>} />
      )}
    </div>
  );
}

/** Tabs with counts. The chosen one is kept in view on a phone, and the arrow keys move between them. */
export function Views<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; count?: number; late?: boolean }[]; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = ref.current;
    const on = row?.querySelector<HTMLElement>("[aria-selected=true]");
    if (!row || !on) return;
    // only the row scrolls, never the page
    const from = on.offsetLeft - 24;
    const to = on.offsetLeft + on.offsetWidth + 32 - row.clientWidth;
    if (row.scrollLeft > from) row.scrollLeft = from;
    else if (row.scrollLeft < to) row.scrollLeft = to;
  }, [value, options.length]);
  return (
    <div
      ref={ref}
      className="views no-print"
      role="tablist"
      aria-label={label}
      onKeyDown={(e) => {
        const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const next = options[(options.findIndex((o) => o.value === value) + step + options.length) % options.length];
        onChange(next.value);
        ref.current?.querySelectorAll<HTMLElement>("[role=tab]")[options.indexOf(next)]?.focus();
      }}
    >
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={o.value === value} tabIndex={o.value === value ? 0 : -1} className="view-tab" onClick={() => onChange(o.value)}>
          {o.label}
          {!!o.count && <span className={cx("view-count num", o.late && "late")}>{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder, width = 260 }: { value: string; onChange: (v: string) => void; placeholder: string; width?: number }) {
  const box = useEarly<HTMLInputElement>(value, onChange);
  return (
    <label className="search-box no-print" style={{ "--w": `${width}px` } as React.CSSProperties}>
      <Search size={16} />
      <input ref={box} type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </label>
  );
}

/** A label and a value, for summaries */
export function Fact({ label, children, strong }: { label: React.ReactNode; children: React.ReactNode; strong?: boolean }) {
  return (
    <div className={cx("fact", strong && "is-strong")}>
      <div>{label}</div>
      <div>{children}</div>
    </div>
  );
}

export function Figure({ label, value, note, late }: { label: string; value: React.ReactNode; note?: React.ReactNode; late?: boolean }) {
  return (
    <div className="figure">
      <div className="figure-label">{label}</div>
      <div className={cx("figure-value num", late && "late")}>{value}</div>
      {note && <div className="figure-note">{note}</div>}
    </div>
  );
}

/** Two to four figures side by side, fewer where they do not fit. On a phone they become rows, so long amounts never touch each other. */
export function Figures({ children, n = 3, className }: { children: React.ReactNode; n?: number; className?: string }) {
  return (
    <div className={cx("figures", n === 4 && "is-four", className)} style={{ "--n": n } as React.CSSProperties}>
      {children}
    </div>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}
