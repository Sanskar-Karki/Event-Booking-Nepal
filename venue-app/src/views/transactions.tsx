"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Paperclip, ScrollText, X } from "lucide-react";
import { useSlow } from "@/components/fields";
import { Day, Dot, EmptyState, Failed, Loading, Money, PageTitle, SearchBox, Two, Views } from "@/components/kit";
import { RangePicker, useRange } from "@/components/range";
import { usePanel } from "@/components/record/panel";
import { DataTable, More } from "@/components/table";
import { qs } from "@/lib/api";
import { useParam } from "@/lib/param";
import type { Entry, EntryPage } from "@/lib/types";
import { ENTRY_LABEL } from "@/shared/types";
import { Button } from "@/ui/button";
import { usePaged } from "./events";
import css from "./transactions.module.css";

const KINDS = [
  { value: "all", label: "Everything", types: "" },
  { value: "customers", label: "Customers", types: "collection,refund,event_income,extra_charge,credit_note,income_undo,write_off,forfeit" },
  { value: "bills", label: "Bills", types: "bill,bill_payment" },
  { value: "expenses", label: "Expenses", types: "expense" },
  { value: "transfers", label: "Moved", types: "transfer" },
  { value: "other", label: "Adjustments and tax", types: "adjustment,journal,tax_payment,reversal,opening" },
];

export function TransactionsView() {
  const params = useSearchParams();
  const supplier = params.get("supplier") ?? undefined;
  const [kind, setKind] = useParam("kind", "all");
  const [, setSupplier] = useParam("supplier", "");
  const [q, setQ] = useState("");
  const slow = useSlow(q.trim(), 200);
  const dated = params.has("from") || !!supplier;
  const { range, set, months } = useRange();
  const panel = usePanel();
  const types = KINDS.find((k) => k.value === kind)?.types;
  // a search looks through every month
  const when = slow || (dated && !params.has("from")) ? {} : { from: range?.from, to: range?.to };
  const list = usePaged<EntryPage>((cursor) => `/entries${qs({ type: types, q: slow, supplier, ...when, cursor })}`);
  const rows = list.data?.pages.flatMap((p) => p.rows) ?? [];
  return (
    <>
      <PageTitle back={{ href: "/reports", label: "Reports" }} title="Transactions" subtitle="Everything recorded. Nothing here can be edited or deleted, only reversed." action={<RangePicker range={range} set={set} months={months} />} />
      <div className="filters">
        <Views label="Kind" value={kind} onChange={setKind} options={KINDS} />
        <SearchBox value={q} onChange={setQ} placeholder="Voucher, name or reference" />
      </div>
      {supplier && <Button size="sm" end={<X size={13} />} onClick={() => setSupplier("")} className="mb-12">One supplier only</Button>}
      {list.error && !list.data ? (
        <Failed error={list.error} retry={() => void list.refetch()} />
      ) : !list.data || (!range && !slow) ? (
        <Loading rows={9} />
      ) : !rows.length ? (
        <div className="card"><EmptyState flat icon={ScrollText} title={slow ? `Nothing found for “${slow}”` : "Nothing in this period"} /></div>
      ) : (
        <DataTable<Entry>
          dim={list.isPlaceholderData}
          rows={rows}
          id={(e) => e.id}
          open={(e) => panel.entry(e.id)}
          cols={[
            { label: "Date", width: 104, cell: (e) => <Day date={e.entry_date} /> },
            { label: "What happened", width: "50%", cell: (e) => <Two top={e.narration} bottom={[ENTRY_LABEL[e.type], e.reference].filter(Boolean).join(" · ")} /> },
            { label: "Voucher", cell: (e) => <div className="flex items-center gap-6 muted nowrap">{e.number}{e.files > 0 && <Paperclip size={13} aria-label="Has papers attached" />}{e.reversed_by && <Dot label="Reversed" className={css.reversedDot} />}</div>, from: 910 },
            { label: "Method", cell: (e) => <span className={e.method ? "nowrap" : "ghost"}>{e.method || "–"}</span> },
            { label: "Amount", right: true, cell: (e) => <Money value={e.amount} muted={!!e.reversed_by} className={e.reversed_by ? css.reversed : undefined} /> },
          ]}
          phone={(e) => (
            <>
              <Two top={e.narration} bottom={<><Day date={e.entry_date} /> · {ENTRY_LABEL[e.type]}</>} />
              {e.files > 0 && <Paperclip size={13} className="faint" aria-label="Has papers attached" />}
              <div className="right text-sm"><Money value={e.amount} muted={!!e.reversed_by} className={e.reversed_by ? css.reversed : undefined} />{(e.reversed_by || e.method) && <div className="caption">{e.reversed_by ? "Reversed" : e.method}</div>}</div>
            </>
          )}
        />
      )}
      <More show={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} />
    </>
  );
}
