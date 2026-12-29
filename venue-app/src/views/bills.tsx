"use client";

import { useState } from "react";
import { CircleCheck, Pencil, ReceiptText, Truck } from "lucide-react";
import { useSlow } from "@/components/fields";
import { Day, Dot, EmptyState, Failed, Figure, Figures, InitialsAvatar, Loading, Money, PageTitle, Row, SearchBox, Section, Two, Views } from "@/components/kit";
import { usePanel } from "@/components/record/panel";
import { useSession } from "@/components/session";
import { DataTable, More } from "@/components/table";
import { qs, useGet } from "@/lib/api";
import { rs } from "@/lib/format";
import { useParam } from "@/lib/param";
import type { Bill, BillPage, Supplier, SupplierDetail } from "@/lib/types";
import { ENTRY_LABEL, type EntryType } from "@/shared/types";
import { Button } from "@/ui/button";
import css from "./bills.module.css";
import { usePaged } from "./events";

export function BillsView() {
  const [view, setView] = useParam("view", "open");
  const [q, setQ] = useState("");
  const slow = useSlow(q.trim(), 200);
  const panel = usePanel();
  const { can } = useSession();
  const supplierTab = view === "suppliers";
  return (
    <>
      <PageTitle
        title="Suppliers"
        subtitle="What you bought, what you paid and what you still owe"
        action={
          can("books.post") && (
            <>
              <Button onClick={() => panel.record("expense")}>Add expense</Button>
              <Button onClick={() => panel.record(supplierTab ? "supplier" : "bill")}>{supplierTab ? "Add supplier" : "Add bill"}</Button>
              <Button variant="primary" onClick={() => panel.record("pay")}>Pay supplier</Button>
            </>
          )
        }
      />
      <Totals />
      <div className="filters">
        <Views label="What to show" value={view} onChange={(v) => (setQ(""), setView(v))} options={[{ value: "open", label: "To pay" }, { value: "all", label: "All bills" }, { value: "suppliers", label: "Suppliers" }]} />
        <SearchBox value={q} onChange={setQ} placeholder={supplierTab ? "Supplier name or phone" : "Supplier, bill number or item"} />
      </div>
      {supplierTab ? <Suppliers q={slow} /> : <BillList view={view === "all" ? "all" : "open"} q={slow} />}
    </>
  );
}

function Totals() {
  const t = useGet<BillPage>("/bills?view=open").data?.totals;
  return (
    <div className="card pad"><Figures>
      <Figure label="To pay" value={t ? rs(t.open) : "–"} note={t && `${t.open_count} ${t.open_count === 1 ? "bill" : "bills"}`} />
      <Figure label="Late" value={t ? rs(t.overdue) : "–"} late={!!t?.overdue} note={t && `${t.overdue_count} ${t.overdue_count === 1 ? "bill" : "bills"}`} />
      <Figure label="Due in 7 days" value={t ? rs(t.week) : "–"} note={t && `${t.week_count} ${t.week_count === 1 ? "bill" : "bills"}`} />
    </Figures></div>
  );
}

function BillState({ b }: { b: Bill }) {
  const { today } = useSession();
  if (b.voided_at) return <Dot label="Reversed" />;
  if (!b.due) return <Dot label="Paid" tone="good" />;
  if (b.due_date < today) return <Dot label="Late" tone="bad" />;
  return <Dot label={b.due < b.total ? "Part paid" : "To pay"} tone="wait" />;
}

function BillList({ view, q, supplier }: { view: "open" | "all"; q: string; supplier?: number }) {
  const panel = usePanel();
  const { today, can } = useSession();
  const list = usePaged<BillPage>((cursor) => `/bills${qs({ view, q, supplier, cursor })}`);
  const rows = list.data?.pages.flatMap((p) => p.rows) ?? [];
  if (list.error && !list.data) return <Failed error={list.error} retry={() => void list.refetch()} />;
  if (!list.data) return <Loading />;
  if (!rows.length)
    return <div className="card"><EmptyState flat icon={q ? ReceiptText : CircleCheck} title={q ? `Nothing found for “${q}”` : view === "open" ? "No bills waiting" : "No bills yet"} hint={q || !can("books.post") ? undefined : "Add a bill when goods arrive, even if you pay later"} /></div>;
  const late = (b: Bill) => b.due > 0 && b.due_date < today;
  return (
    <>
      <DataTable<Bill>
        dim={list.isPlaceholderData}
        rows={rows}
        id={(b) => b.id}
        open={(b) => panel.bill(b.id)}
        cols={[
          // on a supplier's own page the bill number leads, with what was bought under it
          ...(supplier
            ? [{ label: "Bill no.", width: "40%", cell: (b: Bill) => <Two top={b.bill_no} bottom={b.items} /> }]
            : [{ label: "Supplier", width: "34%", cell: (b: Bill) => <Two top={b.supplier} bottom={b.items} /> }, { label: "Bill no.", cell: (b: Bill) => <span className="nowrap">{b.bill_no}</span> }]),
          { label: "Bill date", cell: (b) => <Day date={b.bill_date} />, from: supplier ? undefined : 910 },
          { label: "Pay by", cell: (b) => <span className={late(b) ? "late" : undefined}><Day date={b.due_date} /></span> },
          { label: "State", cell: (b) => <BillState b={b} />, from: 910 },
          { label: "Bill", right: true, cell: (b) => <Money value={b.total} muted={!!b.voided_at} /> },
          { label: "Left to pay", right: true, cell: (b) => <Money value={b.due} /> },
        ]}
        phone={(b) => (
          <>
            <Two top={supplier ? b.bill_no : b.supplier} bottom={<span className={late(b) ? "late" : undefined}>{b.due ? <>{late(b) ? "Was due" : "Due"} <Day date={b.due_date} /></> : <>{!supplier && `${b.bill_no} · `}<Day date={b.bill_date} /></>}</span>} />
            <div className="right text-sm">{b.due ? <Money value={b.due} /> : <><Money value={b.total} muted={!!b.voided_at} /><div className="flex justify-end"><BillState b={b} /></div></>}</div>
          </>
        )}
      />
      <More show={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} />
    </>
  );
}

function Suppliers({ q }: { q: string }) {
  const { data, error, refetch } = useGet<Supplier[]>("/suppliers");
  if (error && !data) return <Failed error={error} retry={() => void refetch()} />;
  if (!data) return <Loading />;
  const low = q.toLowerCase();
  const rows = data.filter((s) => !low || s.name.toLowerCase().includes(low) || s.phone.includes(low));
  if (!rows.length) return <div className="card"><EmptyState flat icon={Truck} title={q ? `Nothing found for “${q}”` : "No suppliers yet"} hint={q ? undefined : "They are also added while you enter a bill"} /></div>;
  return (
    <DataTable<Supplier>
      rows={rows}
      id={(s) => s.id}
      href={(s) => `/suppliers/${s.id}`}
      cols={[
        { label: "Supplier", width: "34%", cell: (s) => <div className="flex items-center gap-12"><InitialsAvatar name={s.name} size={30} /><Two top={s.name} bottom={s.phone || "No phone number"} /></div> },
        { label: "PAN", cell: (s) => s.pan || <span className="ghost">–</span>, from: 910 },
        { label: "Last bill", cell: (s) => (s.last_bill ? <Day date={s.last_bill} /> : "–") },
        { label: "Bought so far", right: true, cell: (s) => <Money value={s.billed} /> },
        { label: "Late", right: true, cell: (s) => <Money value={s.overdue} late={s.overdue > 0} /> },
        { label: "To pay", right: true, cell: (s) => <Money value={s.due} /> },
      ]}
      phone={(s) => (
        <>
          <InitialsAvatar name={s.name} />
          <Two top={s.name} bottom={s.phone || "No phone number"} />
          <div className="text-sm"><Money value={s.due} late={s.overdue > 0} /></div>
        </>
      )}
    />
  );
}

export function SupplierView({ id }: { id: string }) {
  const { data, error, refetch } = useGet<SupplierDetail>(`/suppliers/${id}`, { keep: false });
  const panel = usePanel();
  const { can } = useSession();
  const [tab, setTab] = useParam("view", "bills");
  if (error && !data) return <Failed title="Supplier" error={error} retry={() => void refetch()} back={{ href: "/bills?view=suppliers", label: "Go to Suppliers" }} />;
  if (!data) return <Loading title />;
  const { supplier: s, statement } = data;
  return (
    <>
      <PageTitle
        back={{ href: "/bills?view=suppliers", label: "Suppliers" }}
        title={s.name}
        subtitle={[s.phone, s.pan && `PAN ${s.pan}`, s.address].filter(Boolean).join(" · ") || "No contact details"}
        action={
          can("books.post") && (
            <>
              <Button aria-label="Edit supplier" title="Edit supplier" onClick={() => panel.record("supplier", { supplier: s })} className="is-square"><Pencil size={16} /></Button>
              <Button onClick={() => panel.record("bill", { supplier: s })}>Add bill</Button>
              {s.due > 0 && <Button variant="primary" onClick={() => panel.record("pay", { supplier: s })}>Pay {rs(s.due)}</Button>}
            </>
          )
        }
      />
      <div className="card pad mb-12"><Figures>
        <Figure label="To pay" value={rs(s.due)} />
        <Figure label="Late" value={rs(s.overdue)} late={s.overdue > 0} />
        <Figure label="Bought so far" value={rs(s.billed)} note={`${s.bills} ${s.bills === 1 ? "bill" : "bills"}`} />
      </Figures></div>
      <div className="mb-12"><Views label="What to show" value={tab} onChange={setTab} options={[{ value: "bills", label: "Bills" }, { value: "statement", label: "Statement" }]} /></div>
      {tab === "bills" ? (
        <BillList view="all" q="" supplier={s.id} />
      ) : (
        <Section title="Every bill and payment" action={<Button variant="ghost" size="sm" href={`/transactions?supplier=${s.id}`}>Open in transactions</Button>}>
          {statement.map((x) => (
            <Row key={x.entry_id} onClick={() => panel.entry(x.entry_id)}>
              <Two top={ENTRY_LABEL[x.type as EntryType]} bottom={<><Day date={x.entry_date} /> · {x.reference || x.number}</>} />
              <Money value={x.change} sign className="text-sm" />
              <div className={`right ${css.running}`}><Money value={x.running} className="text-sm" /><div className="caption">owed then</div></div>
            </Row>
          ))}
          {!statement.length && <EmptyState icon={ReceiptText} title="Nothing yet" />}
        </Section>
      )}
    </>
  );
}
