"use client";

import Link from "next/link";
import { useState } from "react";
import { Activity, ArrowRight, BookOpen, Check, CircleAlert, Lock, LockOpen, Pencil, Plus } from "lucide-react";
import { TextInput, useSlow } from "@/components/fields";
import { Dot, EmptyState, Failed, InitialsAvatar, Loading, Money, Note, PageTitle, Row, SearchBox, Section, Tag, Two, Views } from "@/components/kit";
import { stamp } from "@/components/record/entry";
import { usePanel } from "@/components/record/panel";
import { useSession } from "@/components/session";
import { DataTable, More } from "@/components/table";
import { toast } from "@/components/Toaster";
import { qs, useGet, useSave } from "@/lib/api";
import type { Account, Check as CheckItem, Period } from "@/lib/types";
import { formatBS } from "@/shared/dates";

import type { PeriodStatus } from "@/shared/types";
import { Button, IconButton } from "@/ui/button";
import css from "./books.module.css";
import { usePaged } from "./events";

// ---------- closing a month ----------

const PERIOD: Record<PeriodStatus, { label: string; tone: "good" | "wait" | "neutral" }> = { open: { label: "Open", tone: "good" }, review: { label: "In review", tone: "wait" }, closed: { label: "Closed", tone: "neutral" } };

export function MonthsView() {
  const { data, error, refetch } = useGet<Period[]>("/periods");
  const { today } = useSession();
  const [pick, setPick] = useState<number | null>(null);
  if (error && !data) return <Failed error={error} retry={() => void refetch()} />;
  if (!data) return <Loading title />;
  const next = data.filter((p) => p.status !== "closed" && p.end_date < today).at(-1);
  const chosen = data.find((p) => p.id === pick) ?? next ?? data[0];
  return (
    <>
      <PageTitle back={{ href: "/reports", label: "Reports" }} title="Close month" subtitle="After a month is closed, nothing in it can change. Reports you printed stay true." />
      <div className={css.months}>
        <div className={`card card-clip ${css.list}`}>
          {data.map((p) => (
            <Row key={p.id} onClick={() => (setPick(p.id), window.scrollTo({ top: 0, behavior: "smooth" }))} className={p.id === chosen.id ? css.chosen : undefined}>
              <Two top={p.label} bottom={`${p.entries} transactions`} />
              <div className="right text-sm"><Money value={p.income - p.expense} /><div className="caption">{p.income - p.expense < 0 ? "loss" : "profit"}</div></div>
              <div className={css.state}><Dot {...(p.end_date >= today && p.status === "open" ? { label: "This month", tone: "good" as const } : PERIOD[p.status])} /></div>
            </Row>
          ))}
        </div>
        <div className={css.panel}><MonthPanel key={chosen.id} p={chosen} oldestOpen={data.filter((x) => x.status !== "closed").at(-1)?.id === chosen.id} /></div>
      </div>
    </>
  );
}

function MonthPanel({ p, oldestOpen }: { p: Period; oldestOpen: boolean }) {
  const { today, can } = useSession();
  const checks = useGet<CheckItem[]>(p.status === "closed" ? null : `/periods/${p.id}/checklist`, { keep: false }).data;
  const { save, saving, error } = useSave();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const running = p.end_date >= today;
  const act = async (action: "review" | "close" | "reopen" | "open", text: string) => {
    if (await save("POST", `/periods/${p.id}`, { action, reason })) (toast(text), setAsking(false), setReason(""));
  };
  const blocked = checks?.some((c) => c.blocking && !c.ok);
  const loose = checks?.filter((c) => !c.ok && !c.blocking).length ?? 0;
  return (
    <Section title={p.label} action={<Tag {...(running && p.status === "open" ? { label: "Still running", tone: "good" as const } : PERIOD[p.status])} />}>
      <div className={css.sums}>
        <span>Income <Money value={p.income} className={css.ink} /></span>
        <span>Expenses <Money value={p.expense} className={css.ink} /></span>
        <Link href={`/reports/profit-loss?from=${p.start_date}&to=${p.end_date}`} className="link-btn">Open report</Link>
      </div>
      {checks?.map((c) => {
        const body = (
          <>
            <span className={`${css.mark} ${c.ok ? css.ok : c.blocking ? css.bad : css.wait}`}>{c.ok ? <Check size={13} strokeWidth={2.5} /> : <CircleAlert size={14} />}</span>
            <Two top={c.title} bottom={c.ok ? undefined : c.hint} />
            {!c.ok && <ArrowRight size={15} className="faint" />}
          </>
        );
        return c.ok ? <Row key={c.key}>{body}</Row> : <Row key={c.key} href={c.href}>{body}</Row>;
      })}
      <div className={css.foot}>
        {error && <Note bad className={css.error}>{error.message}</Note>}
        {p.status === "closed" ? (
          asking ? (
            <div className="col gap-10">
              <TextInput label="Why does it need to open again?" value={reason} onChange={setReason} autoFocus placeholder="A supplier bill was missed" />
              <div className="flex gap-8"><Button onClick={() => setAsking(false)}>Keep it closed</Button><Button variant="primary" disabled={saving || reason.trim().length < 4} onClick={() => void act("reopen", `${p.label} is open again`)}>Reopen {p.label}</Button></div>
            </div>
          ) : can("month.reopen") ? (
            <Button icon={<LockOpen size={15} />} onClick={() => setAsking(true)}>Reopen</Button>
          ) : (
            <Note>Only the owner can reopen a closed month.</Note>
          )
        ) : running ? (
          <Note>You can close it after {formatBS(p.end_date)}.</Note>
        ) : !oldestOpen ? (
          <Note>Close the month before it first.</Note>
        ) : (
          <div className="col gap-10">
            {loose > 0 && <Note>{loose} {loose === 1 ? "thing" : "things"} above could still be looked at. You can close anyway.</Note>}
            <div className="flex wrap gap-8">
              <Button variant="primary" icon={<Lock size={15} />} disabled={!checks || blocked || saving} onClick={() => void act("close", `${p.label} is closed`)}>Close {p.label}</Button>
              {p.status === "open" ? <Button disabled={saving} onClick={() => void act("review", `${p.label} is ready for review`)}>Send for review</Button> : <Button variant="ghost" disabled={saving} onClick={() => void act("open", `${p.label} is open`)}>Take back from review</Button>}
            </div>
          </div>
        )}
      </div>
      {p.history.length > 0 && (
        <div className={`col gap-4 ${css.history}`}>
          {p.history.map((h, i) => <span key={i} className="caption">{{ closed: "Closed", reopened: "Reopened", review: "Sent for review", open: "Taken back" }[h.action] ?? h.action} by {h.user}, {stamp(h.at)}{h.reason && ` · “${h.reason}”`}</span>)}
        </div>
      )}
    </Section>
  );
}

// ---------- chart of accounts ----------

const GROUPS = [
  { key: "Asset", label: "What you have" },
  { key: "Liability", label: "What you owe, and owner's money" },
  { key: "Income", label: "What you earn" },
  { key: "Expense", label: "What you spend" },
] as const;

export function AccountsView() {
  const { data, error, refetch } = useGet<Account[]>("/accounts");
  const panel = usePanel();
  const { can } = useSession();
  const [q, setQ] = useState("");
  const [tab, setTab] = useState("all");
  if (error && !data) return <Failed error={error} retry={() => void refetch()} />;
  if (!data) return <Loading title rows={10} />;
  const low = q.trim().toLowerCase();
  const list = data.filter((a) => (!low || `${a.code} ${a.name} ${a.description}`.toLowerCase().includes(low)) && (low || a.status === "active" || tab === "off") && (tab !== "off" || a.status === "inactive"));
  const off = data.filter((a) => a.status === "inactive").length;
  const shown = GROUPS.filter((g) => tab === "all" || tab === "off" || tab === g.key).map((g) => ({ ...g, rows: list.filter((a) => a.category === g.key) })).filter((g) => g.rows.length);
  const edit = can("accounts.setup");
  return (
    <>
      <PageTitle back={{ href: "/reports", label: "Reports" }} title="Accounts" subtitle="The boxes every rupee is sorted into" action={edit && <><Button onClick={() => panel.record("opening")}>Opening balances</Button><Button icon={<Plus size={16} />} onClick={() => panel.record("account")}>New account</Button></>} />
      <div className={css.bar}>
        <Views label="Kind" value={tab} onChange={setTab} options={[{ value: "all", label: "All" }, { value: "Asset", label: "Have" }, { value: "Liability", label: "Owe" }, { value: "Income", label: "Earn" }, { value: "Expense", label: "Spend" }, ...(off ? [{ value: "off", label: "Not in use", count: off }] : [])]} />
        <SearchBox value={q} onChange={setQ} placeholder="Name or code" />
      </div>
      <div className="col gap-16">
        {shown.map((g) => (
          <Section key={g.key} title={g.label} count={g.rows.length}>
            <DataTable<Account> card={false} rows={g.rows} id={(a) => a.id} href={(a) => `/reports/ledger?account=${a.id}`}
              cols={[
                { label: "Code", width: 76, cell: (a) => <span className="muted">{a.code}</span> },
                { label: "Account", cell: (a) => <Two top={a.name} bottom={a.description} className={css.account} /> },
                { label: "Kind", width: 190, cell: (a) => <span className="muted">{a.profile}</span>, wide: true },
                { label: "Balance", width: 150, right: true, cell: (a) => <Money value={g.key === "Asset" || g.key === "Expense" ? a.balance : -a.balance} /> },
                ...(edit ? [{ label: "", width: 56, right: true, cell: (a: Account) => <IconButton small label={`Edit ${a.name}`} onClick={() => panel.record("account", { account: a })} className={css.quiet}><Pencil size={15} /></IconButton> }] : []),
              ]}
              phone={(a) => <><Two top={a.name} bottom={`${a.code} · ${a.profile}`} /><Money value={g.key === "Asset" || g.key === "Expense" ? a.balance : -a.balance} className="text-sm" /></>}
            />
          </Section>
        ))}
        {!shown.length && <div className="card"><EmptyState flat icon={BookOpen} title={`Nothing found for “${q}”`} /></div>}
      </div>
    </>
  );
}

// ---------- who did what ----------

interface Act { id: number; at: string; user_name: string; role: string; action: string; summary: string; entity: string; entity_id: number | null }
export function ActivityView() {
  const [q, setQ] = useState("");
  const slow = useSlow(q.trim(), 200);
  const panel = usePanel();
  const list = usePaged<{ rows: Act[]; next: number | null }>((before) => `/activity${qs({ q: slow, before })}`);
  const rows = list.data?.pages.flatMap((p) => p.rows) ?? [];
  const day = (a: Act) => formatBS(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" }).format(new Date(a.at)));
  return (
    <>
      <PageTitle back={{ href: "/reports", label: "Reports" }} title="Activity" subtitle="Who did what, and when. This list cannot be edited by anyone." action={<SearchBox value={q} onChange={setQ} placeholder="Person or action" />} />
      {list.error && !list.data ? <Failed error={list.error} retry={() => void list.refetch()} /> : !list.data ? <Loading rows={9} /> : !rows.length ? <div className="card"><EmptyState flat icon={Activity} title={slow ? `Nothing found for “${slow}”` : "Nothing yet"} /></div> : (
        <div className={`card card-clip ${css.feed}`}>
          {rows.map((a, i) => {
            const body = (
              <>
                <InitialsAvatar name={a.user_name} size={28} />
                <Two top={<>{a.action}<span className={css.summary}> · {a.summary}</span></>} bottom={`${a.user_name}, ${a.role}`} />
                <span className="caption nowrap">{stamp(a.at).split(", ").at(-1)}</span>
              </>
            );
            return (
              <div key={a.id}>
                {(!i || day(a) !== day(rows[i - 1])) && <div className={css.day}>{day(a)}</div>}
                {a.entity === "entry" && a.entity_id ? <Row onClick={() => panel.entry(a.entity_id!)}>{body}</Row> : a.entity === "event" && a.entity_id ? <Row href={`/events/${a.entity_id}`}>{body}</Row> : <Row>{body}</Row>}
              </div>
            );
          })}
        </div>
      )}
      <More show={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} />
    </>
  );
}
