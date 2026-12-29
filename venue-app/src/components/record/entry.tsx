"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { FileText, Paperclip, Printer, Undo2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { attach, useGet, useSave } from "@/lib/api";
import { formatAD, formatBS, rs, stamp } from "@/lib/format";
import type { BillDetail, EntryDetail } from "@/lib/types";
import { amt } from "@/shared/money";
import { ENTRY_LABEL } from "@/shared/types";
import { Button } from "@/ui/button";
import { TextInput } from "../fields";
import { Day, Dot, dots, Fact, Failed, Note, PaidBar, Tag } from "../kit";
import { useSession } from "../session";
import { clearToasts, toast } from "../Toaster";
import { Frame, needReason } from "./frame";
import { usePanel, type Posted } from "./panel";
import css from "./entry.module.css";

const Wait = () => <div className={`col items-center justify-center text-sm ghost ${css.wait}`}>Loading…</div>;

/** One transaction: what, who, the double entry behind it, its papers, and the way to correct it */
export function EntryView({ id }: { id: number }) {
  const { data, error, refetch } = useGet<EntryDetail>(`/entries/${id}`, { keep: false });
  const { can } = useSession();
  const panel = usePanel();
  const qc = useQueryClient();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [told, setTold] = useState(false);
  const { save, saving, error: failed } = useSave();
  const picker = useRef<HTMLInputElement>(null);
  if (error) return <Frame title="Transaction"><Failed error={error} retry={() => void refetch()} /></Frame>;
  if (!data) return <Wait />;
  const { entry: e, lines, files } = data;
  const add = (list: FileList | null) =>
    void Promise.all([...(list ?? [])].map((f) => attach(e.id, f)))
      .then(() => qc.invalidateQueries())
      .catch((x: Error) => toast("Not attached", { detail: x.message, bad: true }));
  const reverse = async () => {
    const r = await save<Posted>("POST", `/entries/${e.id}/reverse`, { reason });
    if (!r) return;
    panel.close();
    clearToasts(e.number); // its Undo has nothing left to undo
    toast(`${e.number} reversed`, { detail: r.number ?? undefined, actions: [{ label: "View", run: () => panel.entry(r.id!) }] });
  };
  const receipt = ["collection", "refund"].includes(e.type) || ["event_income", "extra_charge", "credit_note"].includes(e.type);
  return (
    <Frame
      title={ENTRY_LABEL[e.type]}
      subtitle={<span className="num">{e.number}</span>}
      footer={
        asking ? (
          <form noValidate className="col gap-12" onSubmit={(x) => (x.preventDefault(), needReason(reason) ? setTold(true) : void reverse())}>
            <TextInput label="Why is it being reversed?" value={reason} onChange={setReason} autoFocus placeholder="Entered twice" />
            {told && needReason(reason) ? <Note bad>Still needed: {needReason(reason)}</Note> : failed && <Note bad>{failed.message}</Note>}
            <div className="flex gap-8">
              <Button className="grow" onClick={() => (setAsking(false), setReason(""), setTold(false), panel.settled())}>
                Keep it
              </Button>
              <Button type="submit" className="grow" variant="primary" disabled={saving}>
                Reverse {rs(e.amount)}
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex gap-8 wrap">
            {receipt && (
              <Link href={`/print/${e.id}`} target="_blank" className="btn btn-secondary">
                <Printer size={15} />
                Print {e.type === "collection" || e.type === "refund" ? "receipt" : "bill"}
              </Link>
            )}
            {can("money.collect") && (
              <>
                <Button icon={<Paperclip size={15} />} onClick={() => picker.current?.click()}>
                  Attach
                </Button>
                <input ref={picker} type="file" hidden multiple accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(x) => add(x.target.files)} />
              </>
            )}
            {data.reversible && can("books.reverse") && (
              <Button variant="ghost" onClick={() => setAsking(true)} icon={<Undo2 size={15} />} className={css.pushEnd}>
                Reverse
              </Button>
            )}
          </div>
        )
      }
    >
      <div className={`num ${css.amount}${e.reversed_by ? ` ${css.isReversed}` : ""}`}>{rs(e.amount)}</div>
      <div className="text-md mt-4 mb-12">{e.narration}</div>
      {(e.reversed_by || e.reversal_of) && (
        <div className={css.box}>
          <div className="flex items-center gap-8">
            <Undo2 size={15} className="faint" />
            <span className="text-sm grow">{e.reversed_by ? "This was reversed, so it no longer counts" : "This cancels an earlier transaction"}</span>
            <Button variant="ghost" size="sm" onClick={() => panel.entry((e.reversed_by ?? e.reversal_of)!)}>
              {e.reversed_by_number ?? e.reversal_of_number}
            </Button>
          </div>
        </div>
      )}
      <div className="mb-16">
        <Fact label="Date">
          {formatBS(e.entry_date)} <span className="ghost nowrap">· {formatAD(e.entry_date)}</span>
        </Fact>
        {e.event_id && (
          <Fact label="Booking">
            <TextLink href={`/events/${e.event_id}`}>{e.customer_name} · {e.booking_ref}</TextLink>
          </Fact>
        )}
        {e.supplier_id && can("books.view") && (
          <Fact label="Supplier">
            <TextLink href={`/suppliers/${e.supplier_id}`}>{e.supplier}</TextLink>
          </Fact>
        )}
        {!e.event_id && !e.supplier_id && e.payee && <Fact label="Paid to">{e.payee}</Fact>}
        {e.method && <Fact label="Method">{e.method}</Fact>}
        {e.reference && e.reference !== e.booking_ref && <Fact label="Reference">{e.reference}</Fact>}
        <Fact label="Month">
          {e.period}
          {e.period_status === "closed" && <span className="ghost"> · closed</span>}
        </Fact>
        <Fact label="Entered by">{e.created_by_name}</Fact>
        <Fact label="Entered on">{stamp(e.created_at)}</Fact>
      </div>
      <h3 className="text-xs strong muted mb-4">Debit and credit</h3>
      <div className={css.lines}>
        {lines.map((l) => {
          const body = (
            <>
              <div className={`grow${l.credit ? ` ${css.credit}` : ""}`}>
                <div className="text-sm">{l.account}</div>
                {(l.memo || l.bill_no) && <div className="caption">{dots([l.memo, l.bill_no && `Bill ${l.bill_no}`].filter(Boolean).join(" · "))}</div>}
              </div>
              <div className={`num text-sm ${css.cell}`}>{l.debit ? amt(l.debit) : ""}</div>
              <div className={`num text-sm ${css.cell}`}>{l.credit ? amt(l.credit) : ""}</div>
            </>
          );
          return can("books.view") ? (
            <Link key={l.id} href={`/reports/ledger?account=${l.account_id}&from=${e.period_start}&to=${e.period_end}`} onClick={panel.close} className={css.line}>
              {body}
            </Link>
          ) : (
            <div key={l.id} className={css.line}>
              {body}
            </div>
          );
        })}
      </div>
      {files.length > 0 && (
        <div className="col mt-16 gap-6">
          <h3 className="text-xs strong muted">Papers</h3>
          {files.map((f) => (
            <a key={f.id} href={`/api/v1/files/${f.id}`} target="_blank" rel="noreferrer" className={css.file}>
              {f.mime.startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element -- private file behind the session cookie
                <img src={`/api/v1/files/${f.id}`} alt="" width={44} height={44} className={css.thumb} />
              ) : (
                <FileText size={20} className="faint" />
              )}
              <div className="grow">
                <div className="text-sm truncate" title={f.file_name}>{f.file_name}</div>
                <div className="caption">{f.created_by}</div>
              </div>
            </a>
          ))}
        </div>
      )}
    </Frame>
  );
}

export function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  const panel = usePanel();
  return (
    <Link href={href} onClick={panel.close} className="link-btn">
      {children}
    </Link>
  );
}

export function BillView({ id }: { id: number }) {
  const { data, error, refetch } = useGet<BillDetail>(`/bills/${id}`, { keep: false });
  const { today, can } = useSession();
  const panel = usePanel();
  if (error) return <Frame title="Bill"><Failed error={error} retry={() => void refetch()} /></Frame>;
  if (!data) return <Wait />;
  const { bill: b, lines, history } = data;
  const late = b.due > 0 && b.due_date < today;
  const entry = history.find((h) => h.type === "bill");
  return (
    <Frame
      title={b.supplier}
      subtitle={<span className="num">Bill {b.bill_no}</span>}
      footer={
        <div className="flex gap-8">
          {b.due > 0 && can("books.post") && (
            <Button variant="primary" onClick={() => panel.record("pay", { supplier: { id: b.supplier_id, name: b.supplier }, billIds: [b.id] })}>
              Pay {rs(b.due)}
            </Button>
          )}
          {entry && (
            <Button variant={b.due > 0 ? "ghost" : "secondary"} onClick={() => panel.entry(entry.id)}>
              Open transaction
            </Button>
          )}
        </div>
      }
    >
      <div className={css.top}>
        <div className={`num ${css.amount}`}>{rs(b.total)}</div>
        {b.voided_at ? <Tag label="Reversed" tone="neutral" /> : b.due === 0 ? <Tag label="Paid" tone="good" /> : late ? <Tag label="Late" tone="bad" /> : <Tag label={b.due < b.total ? "Part paid" : "To pay"} tone="wait" />}
      </div>
      {!b.voided_at && <PaidBar paid={b.total - b.due} total={b.total} />}
      <div className={css.facts}>
        {b.due > 0 && b.due < b.total && <Fact strong label="Left to pay">{rs(b.due)}</Fact>}
        <Fact label="Bill date"><Day date={b.bill_date} long /></Fact>
        <Fact label="Pay by">
          <span className={late ? "late" : undefined}><Day date={b.due_date} long /></span>
        </Fact>
        <Fact label="Entered by">{b.created_by}</Fact>
      </div>
      <div className={css.billLines}>
        {lines.map((l) => (
          <div key={l.id} className={`flex justify-between gap-16 text-sm ${css.billLine}`}>
            <div>
              {l.description}
              <div className="caption">{[l.account, l.qty && `${l.qty} ${l.unit}`].filter(Boolean).join(" · ")}</div>
            </div>
            <div className="num">{amt(l.net)}</div>
          </div>
        ))}
        {b.vat > 0 && <Fact label="VAT">{amt(b.vat)}</Fact>}
      </div>
      <h3 className="text-xs strong muted mb-4">History</h3>
      {history.map((h) => (
        <button key={h.id} type="button" onClick={() => panel.entry(h.id)} className={css.history}>
          <span className="col">
            <span className="text-sm">{h.type === "bill_payment" && h.method ? `Paid from ${h.method}` : ENTRY_LABEL[h.type]}</span>
            <span className="caption">
              <Day date={h.entry_date} /> · {h.number}
            </span>
          </span>
          {h.reversed ? <Dot label="Reversed" /> : <span className="num text-sm">{rs(Math.abs(h.change))}</span>}
        </button>
      ))}
    </Frame>
  );
}
