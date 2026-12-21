"use client";

import Link from "next/link";
import { ArrowLeft, CircleAlert, Info, Search, type LucideIcon } from "lucide-react";
import { formatAD, formatBS, formatBSShort } from "@/shared/dates";
import { amt, rs } from "@/shared/money";
import type { EventStatus } from "@/shared/types";
import { Button } from "@/ui/button";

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
          {subtitle && <div className="page-sub">{subtitle}</div>}
        </div>
        {action && <div className="flex wrap gap-8 no-print">{action}</div>}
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
          {action && <div className="shrink-0 nowrap">{action}</div>}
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

/** Two lines of text that never push the amount off the row */
export function Two({ top, bottom, className }: { top: React.ReactNode; bottom?: React.ReactNode; className?: string }) {
  return (
    <div className={cx("two", className)}>
      <div className="two-top">{top}</div>
      {bottom && <div className="two-bottom">{bottom}</div>}
    </div>
  );
}

/** An amount. Red only means money that is late; everything else stays in ink. */
export function Money({ value, plain, sign, late, muted, strong, className }: { value: number; plain?: boolean; sign?: boolean; late?: boolean; muted?: boolean; strong?: boolean; className?: string }) {
  const text = plain ? amt(value) : rs(value);
  return <span className={cx("num", strong && "strong", late ? "late" : (muted || value === 0) && "ghost", className)}>{sign && value > 0 ? `+${text}` : text}</span>;
}

/** BS date, with the AD date on hover */
export function Day({ date, long, ad }: { date: string; long?: boolean; ad?: boolean }) {
  return (
    <span className="nowrap" title={formatAD(date)}>
      {long ? formatBS(date) : formatBSShort(date)}
      {ad && <span className="ghost"> · {formatAD(date)}</span>}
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
  tentative: { label: "Not confirmed", tone: "wait" },
  confirmed: { label: "Confirmed", tone: "good" },
  completed: { label: "Completed", tone: "info" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};
/** A confirmed event whose day has passed still needs to be marked completed */
export const eventState = (e: { status: EventStatus; event_date: string }, today: string) => (e.status !== "completed" && e.status !== "cancelled" && e.event_date < today ? { label: "Waiting to complete", tone: "wait" as Tone } : STATUS[e.status]);

export function InitialsAvatar({ name, size = 32 }: { name: string; size?: number }) {
  const initials = name.split(/\s+/).filter((w) => /^\p{L}/u.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
  return (
    <span className="avatar" aria-hidden style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}>
      {initials || "?"}
    </span>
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
    <div aria-busy="true" aria-label="Loading">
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
export function Failed({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <div className="card">
      <EmptyState flat icon={CircleAlert} title="This could not be loaded" hint={error.message} action={<Button onClick={retry}>Try again</Button>} />
    </div>
  );
}

/** Quiet filter tabs with counts */
export function Views<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; count?: number; late?: boolean }[]; label: string }) {
  return (
    <div className="views no-print" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={o.value === value} className="view-tab" onClick={() => onChange(o.value)}>
          {o.label}
          {!!o.count && <span className={cx("view-count num", o.late && "late")}>{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder, width = 260 }: { value: string; onChange: (v: string) => void; placeholder: string; width?: number }) {
  return (
    <label className="search-box no-print" style={{ "--w": `${width}px` } as React.CSSProperties}>
      <Search size={16} />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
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

/** Two to four figures side by side. On a phone they become rows, so long amounts never touch each other. */
export function Figures({ children, n = 3, className }: { children: React.ReactNode; n?: number; className?: string }) {
  return (
    <div className={cx("figures", className)} style={{ "--n": n } as React.CSSProperties}>
      {children}
    </div>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}
