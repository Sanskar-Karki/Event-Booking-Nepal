"use client";

import Link from "next/link";
import { useState } from "react";
import { Activity, ArrowRight, BookOpen, Check, CircleAlert, Lock, LockOpen, Pencil } from "lucide-react";
import { TextInput, useSlow } from "@/components/fields";
import { Dot, EmptyState, Failed, InitialsAvatar, Loading, Money, Note, PageTitle, Row, SearchBox, Section, Tag, Two, Views, Words } from "@/components/kit";
import { needReason } from "@/components/record/frame";
import { usePanel } from "@/components/record/panel";
import { useSession } from "@/components/session";
import { DataTable, More } from "@/components/table";
import { toast } from "@/components/Toaster";
import { qs, useGet, useSave } from "@/lib/api";
import { formatBS, stamp } from "@/lib/format";
import type { Account, Check as CheckItem, Period } from "@/lib/types";
import { PROFILE_LABEL, type PeriodStatus } from "@/shared/types";
import { Button, IconButton } from "@/ui/button";
import css from "./books.module.css";
import { usePaged } from "./events";

// ---------- closing a month ----------

const PERIOD: Record<PeriodStatus, { label: string; tone: "good" | "wait" | "neutral" }> = { open: { label: "Open", tone: "good" }, review: { label: "In review", tone: "wait" }, closed: { label: "Closed", tone: "neutral" } };

export function MonthsView() {
  const { data, error, refetch } = useGet<Period[]>("/periods");
  const { today } = useSession();
  const [pick, setPick] = useState<number | null>(null);
  if (error && !data) return <Failed title="Close month" error={error} retry={() => void refetch()} />;
  if (!data) return <Loading title />;
  const next = data.filter((p) => p.status !== "closed" && p.end_date < today).at(-1);
  const chosen = data.find((p) => p.id === pick) ?? next ?? data[0];
  return (
    <>
      <PageTitle back={{ href: "/reports", label: "Reports" }} title="Close month" subtitle="After a month is closed, nothing in it can change. Reports you printed stay true." />
      <div className={css.months}>
        <div className={`card card-clip ${css.list}`}>
          {data.map((p) => {
            const state = <Dot {...(p.end_date >= today && p.status === "open" ? { label: "This month", tone: "good" as const } : PERIOD[p.status])} />;
            return (
              <Row key={p.id} onClick={() => (setPick(p.id), window.scrollTo({ top: 0, behavior: "smooth" }))} className={p.id === chosen.id ? css.chosen : undefined}>
                <Two top={p.label} bottom={<><span className="hide-phone">{p.entries} {p.entries === 1 ? "transaction" : "transactions"}</span><span className="only-phone">{state}</span></>} />
                <div className="right text-sm"><Money value={p.income - p.expense} /><div className="caption">{p.income - p.expense < 0 ? "loss" : "profit"}</div></div>
                <div className={`hide-phone ${css.state}`}>{state}</div>
              </Row>
            );
          })}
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
  const [told, setTold] = useState<string | null>(null);
  const running = p.end_date >= today;
  const act = async (action: "review" | "close" | "reopen" | "open", text: string) => {
    setTold(null);
    if (await save("POST", `/periods/${p.id}`, { action, reason })) (toast(text), setAsking(false), setReason(""));
  };
  const reopen = () => {
    const short = needReason(reason);
    if (short) setTold(`Still needed: ${short}`);
    else void act("reopen", `${p.label} is open again`);
  };
  const close = () => {
    if (blocked) setTold("Settle what is marked in red above first");
    else void act("close", `${p.label} is closed`);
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
        {(told ?? error?.message) && <Note bad className={css.error}>{told ?? error?.message}</Note>}
        {p.status === "closed" ? (
          asking ? (
            <form noValidate className="col gap-12" onSubmit={(e) => (e.preventDefault(), reopen())}>
              <TextInput label="Why does it need to open again?" value={reason} onChange={(v) => (setReason(v), setTold(null))} autoFocus placeholder="A supplier bill was missed" />
              <div className="flex wrap gap-8"><Button onClick={() => (setAsking(false), setReason(""), setTold(null))}>Keep it closed</Button><Button type="submit" variant="primary" disabled={saving}>Reopen {p.label}</Button></div>
            </form>
          ) : can("month.reopen") ? (
            <Button icon={<LockOpen size={15} />} onClick={() => setAsking(true)}>Reopen</Button>
          ) : (
            <Note>Only the owner can reopen a closed month</Note>
          )
        ) : running ? (
          <Note>You can close it after {formatBS(p.end_date)}</Note>
        ) : !oldestOpen ? (
          <Note>Close the month before it first</Note>
        ) : (
          <div className="col gap-10">
            {loose > 0 && <Note>{loose} {loose === 1 ? "thing" : "things"} above could still be looked at. You can close anyway.</Note>}
            <div className="flex wrap gap-8">
              <Button variant="primary" icon={<Lock size={15} />} disabled={!checks || saving} onClick={close}>Close {p.label}</Button>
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
  if (error && !data) return <Failed title="Account list" error={error} retry={() => void refetch()} />;
  if (!data) return <Loading title rows={10} />;
  const low = q.trim().toLowerCase();
  const list = data.filter((a) => (!low || `${a.code} ${a.name} ${a.description}`.toLowerCase().includes(low)) && (low || a.status === "active" || tab === "off") && (tab !== "off" || a.status === "inactive"));
  const off = data.filter((a) => a.status === "inactive").length;
  const shown = GROUPS.filter((g) => tab === "all" || tab === "off" || tab === g.key).map((g) => ({ ...g, rows: list.filter((a) => a.category === g.key) })).filter((g) => g.rows.length);
  const edit = can("accounts.setup");
  return (
    <>
      <PageTitle back={{ href: "/reports", label: "Reports" }} title="Account list" subtitle="The boxes every rupee is sorted into" action={edit && <><Button onClick={() => panel.record("opening")}>Opening balances</Button><Button onClick={() => panel.record("account")}>Add account</Button></>} />
      <div className="filters">
        <Views label="Kind" value={tab} onChange={setTab} options={[{ value: "all", label: "All" }, { value: "Asset", label: "Have" }, { value: "Liability", label: "Owe" }, { value: "Income", label: "Earn" }, { value: "Expense", label: "Spend" }, ...(off ? [{ value: "off", label: "Not in use", count: off }] : [])]} />
        <SearchBox value={q} onChange={setQ} placeholder="Name or code" />
      </div>
      <div className="col gap-16">
        {shown.map((g) => (
          <Section key={g.key} title={g.label} count={g.rows.length}>
            <DataTable<Account> card={false} rows={g.rows} id={(a) => a.id} href={(a) => `/reports/ledger?account=${a.id}`}
              cols={[
                { label: "Code", width: 76, cell: (a) => <span className="muted">{a.code}</span> },
                { label: "Account", cell: (a) => <Two top={a.name} bottom={a.description} /> },
                { label: "Kind", width: 190, cell: (a) => <span className="muted">{PROFILE_LABEL[a.profile]}</span>, from: 910 },
                { label: "Balance", width: 150, right: true, cell: (a) => <Money value={g.key === "Asset" || g.key === "Expense" ? a.balance : -a.balance} /> },
                ...(edit ? [{ label: "Edit", quiet: true, width: 56, right: true, cell: (a: Account) => <IconButton small label={`Edit ${a.name}`} onClick={() => panel.record("account", { account: a })} className={css.quiet}><Pencil size={15} /></IconButton> }] : []),
              ]}
              phone={(a) => <><Two top={a.name} bottom={`${a.code} · ${PROFILE_LABEL[a.profile]}`} /><Money value={g.key === "Asset" || g.key === "Expense" ? a.balance : -a.balance} className="text-sm" /></>}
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
                <Two className={css.act} top={<>{a.action}<span className={css.summary}> · <Words text={a.summary} /></span></>} bottom={`${a.user_name}, ${a.role === "Service" ? "the team behind Sewa" : a.role}`} />
                <span className={`caption ${css.at}`}>{stamp(a.at).split(", ").at(-1)}</span>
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
