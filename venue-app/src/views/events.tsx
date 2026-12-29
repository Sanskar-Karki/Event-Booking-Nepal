"use client";

import Link from "next/link";
import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { CalendarDays, CalendarPlus, Ellipsis, FileText, Printer, WalletCards } from "lucide-react";
import { HoldDay, Time, When } from "@/components/booking";
import { useSlow } from "@/components/fields";
import { DateBlock, Day, Dot, EmptyState, eventState, Fact, Failed, Figure, Figures, holdOver, Loading, Money, Note, PageTitle, PaidBar, Row, SearchBox, Section, Two, Views, Words } from "@/components/kit";
import { usePanel, type Flow } from "@/components/record/panel";
import { useSession } from "@/components/session";
import { DataTable, More } from "@/components/table";
import { api, qs, useGet, useSave } from "@/lib/api";
import { formatADLong, formatBS, rs, stamp } from "@/lib/format";
import { useParam } from "@/lib/param";
import type { EventDetail, EventFull, EventPage, EventRow, EventView, Hall, PriceList } from "@/lib/types";
import { ago, CUSTOMER_LATE_DAYS, daysBetween, toBS } from "@/shared/dates";
import { dial } from "@/shared/phone";
import { advanceOf } from "@/shared/slots";
import type { Permission } from "@/shared/permissions";
import { ENTRY_LABEL } from "@/shared/types";
import { Button } from "@/ui/button";
import { Menu, MenuItem, usePhone } from "@/ui/overlay";
import css from "./events.module.css";

/** Pages of 50 that grow as you ask for more. `ready`: false while the address still waits for something, such as the month. */
export function usePaged<P extends { next: string | number | null }>(path: (cursor?: string) => string, ready = true) {
  return useInfiniteQuery<P, Error>({
    enabled: ready,
    queryKey: ["paged", path()],
    queryFn: ({ pageParam, signal }) => api<P>(path(pageParam as string | undefined), { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.next === null ? undefined : String(last.next)),
    placeholderData: (prev) => prev,
  });
}

/** One part of the address, so Back and sharing a link both work */
// Bookings: what is coming first. Completed and cancelled ones are under All.
const VIEWS: { value: EventView; label: string }[] = [
  { value: "upcoming", label: "Coming up" },
  { value: "held", label: "On hold" },
  { value: "waiting", label: "To complete" },
  { value: "owing", label: "Still owe" },
  { value: "all", label: "All" },
];
const left = (e: EventRow) => (e.status === "completed" ? e.receivable : e.status === "cancelled" ? 0 : Math.max(0, e.total - e.advances));
const guests = (n: number) => `${n.toLocaleString("en-IN")} guests`;

export function EventsView() {
  const [view, setView] = useParam("view", "upcoming");
  const [q, setQ] = useState("");
  const slow = useSlow(q.trim(), 200);
  const { can, today } = useSession();
  const panel = usePanel();
  // a search looks everywhere, not only in the open tab
  const list = usePaged<EventPage>((cursor) => `/events${qs({ view: slow ? "all" : view, q: slow, cursor })}`);
  const rows = list.data?.pages.flatMap((p) => p.rows) ?? [];
  const counts = list.data?.pages[0].counts;
  const add = can("bookings.add") && <Button variant="primary" icon={<CalendarPlus size={16} />} onClick={() => panel.record("event")}>New booking</Button>;
  const empty: Partial<Record<string, { title: string; hint?: string }>> = {
    upcoming: { title: "Nothing is booked yet", hint: "Add a booking here, or press a free evening on the calendar" },
    held: { title: "No dates on hold", hint: "Hold a date for a family that is still deciding. It frees itself if they do not come back." },
    waiting: { title: "Every past event is completed" },
    owing: { title: "Nobody owes you money", hint: "What is left for events still to come is under Coming up" },
  };
  return (
    <>
      <PageTitle title="Bookings" subtitle="Every family: their date, their hall, and what they still have to pay" action={add} />
      <div className="filters">
        <Views label="Which bookings" value={slow ? "all" : (view as EventView)} onChange={(v) => (setQ(""), setView(v))} options={VIEWS.filter((v) => v.value !== "waiting" || view === "waiting" || (can("events.manage") && !!counts?.waiting)).map((v) => ({ ...v, count: v.value === "all" ? undefined : counts?.[v.value] }))} />
        <SearchBox value={q} onChange={setQ} placeholder="Name, phone or number" />
      </div>
      {list.error && !list.data ? (
        <Failed error={list.error} retry={() => void list.refetch()} />
      ) : !list.data ? (
        <Loading rows={8} />
      ) : !rows.length ? (
        <div className="card">
          <EmptyState flat icon={CalendarDays} title={slow ? `Nothing found for “${slow}”` : (empty[view]?.title ?? "No bookings here")} hint={slow ? "Try part of the name, or the last digits of the phone number" : empty[view]?.hint} action={!slow && (view === "upcoming" || view === "held") ? add : undefined} />
        </div>
      ) : (
        <DataTable<EventRow>
          dim={list.isPlaceholderData}
          rows={rows}
          id={(e) => e.id}
          href={(e) => `/events/${e.id}`}
          cols={[
            { label: "Family", width: "28%", cell: (e) => <div className="flex items-center gap-12"><DateBlock date={e.event_date} today={today} /><Two className={css.family} top={e.customer_name} bottom={`${e.event_type} · ${e.booking_ref}`} /></div> },
            { label: "Hall", cell: (e) => <Two className={css.hallCell} top={e.hall || "Not chosen"} bottom={e.guests ? guests(e.guests) : undefined} /> },
            { label: "Time", cell: (e) => <span className="text-sm"><Time shift={e.shift} held={e.status === "tentative"} off={e.status === "cancelled"} /></span> },
            { label: "State", cell: (e) => <State e={e} today={today} />, from: 910 },
            { label: "Agreed", right: true, cell: (e) => <Money value={e.billed} />, from: 1020 },
            { label: "Paid", right: true, width: 140, from: 840, cell: (e) => <Paid e={e} /> },
            { label: "Left", right: true, cell: (e) => <Money value={left(e)} late={isLate(e, today)} /> },
          ]}
          phone={(e) => (
            <>
              <DateBlock date={e.event_date} today={today} />
              <Two top={e.customer_name} bottom={<When e={e} />} />
              <div className="right text-sm">
                {e.status === "tentative" ? <><Dot {...eventState(e, today)} /><HoldDay e={e} today={today} /></> : left(e) ? <><Money value={left(e)} late={isLate(e, today)} /><div className="caption">left</div></> : <Dot label={e.status === "cancelled" ? "Cancelled" : "Paid"} tone={e.status === "cancelled" ? "neutral" : "good"} />}
              </div>
            </>
          )}
        />
      )}
      <More show={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} />
    </>
  );
}
const isLate = (e: EventRow, today: string) => e.receivable > 0 && daysBetween(e.event_date, today) > CUSTOMER_LATE_DAYS;

function State({ e, today }: { e: EventRow; today: string }) {
  const s = eventState(e, today);
  return (
    <div>
      <Dot {...s} />
      {e.status === "tentative" && <HoldDay e={e} today={today} className={css.until} />}
    </div>
  );
}

export function Paid({ e }: { e: EventRow }) {
  return (
    <div>
      <Money value={e.received} />
      {e.billed > 0 && <div className="flex justify-end mt-4"><PaidBar paid={e.received} total={e.billed} width={92} /></div>}
    </div>
  );
}

// ---------- one booking ----------

export function EventDetailView({ id }: { id: string }) {
  const { data, error, refetch } = useGet<EventDetail>(`/events/${id}`, { keep: false });
  const { can, today } = useSession();
  const panel = usePanel();
  const phone = usePhone();
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const halls = useGet<Hall[]>("/halls", { staleTime: 60_000 }).data;
  if (error && !data) return <Failed title="Booking" error={error} retry={() => void refetch()} back={{ href: "/events", label: "Go to Bookings" }} />;
  if (!data) return <Loading title rows={7} />;
  const { event: e, entries, documents, activity, others } = data;
  const done = e.status === "completed";
  const gone = e.status === "cancelled";
  const held = e.status === "tentative";
  const past = e.event_date < today;
  const owes = done ? e.receivable : Math.max(0, e.total - e.advances);
  const days = daysBetween(today, e.event_date);
  const changed = e.billed - e.total;
  // whatever was billed and is neither received nor still owed has been given up
  const writtenOff = done ? e.billed - e.received - (e.receivable - e.advances) : 0;
  const actions: { flow: Flow; label: string; perm: Permission; show: boolean }[] = [
    { flow: "charge", label: "Add extra charge", perm: "events.manage", show: done },
    { flow: "credit", label: "Reduce the bill (credit note)", perm: "refunds", show: done },
    { flow: "refund", label: "Refund", perm: "refunds", show: !gone && e.advances > 0 },
    { flow: "keep", label: "Keep the advance", perm: "refunds", show: gone && e.advances > 0 },
    { flow: "writeoff", label: "Write off what is due", perm: "refunds", show: done && e.receivable > 0 },
    { flow: "undo", label: "Undo completion", perm: "books.reverse", show: done },
    { flow: "cancel", label: "Cancel booking", perm: "events.manage", show: !done && !gone && !held },
  ];
  const more = actions.filter((a) => a.show && can(a.perm));
  const start = (flow: Flow) => (setMenu(null), panel.record(flow, { event: e }));
  // completing, undoing and completing again leaves several bills; only the last one stands
  const invoice = done ? documents.findLast((d) => d.kind === "invoice" && entries.some((x) => x.id === d.entry_id && x.type === "event_income")) : undefined;
  const hall = halls?.find((h) => h.id === e.hall_id);
  const slip = !done && !gone;
  const finish = !done && !gone && !held && past && can("events.manage");
  const crowded = phone && finish && owes > 0 && can("money.collect");
  const whole = () => (setMenu(null), panel.day(e.event_date));
  return (
    <>
      <PageTitle
        back={{ href: "/events", label: "Bookings" }}
        title={e.customer_name}
        adornment={<Dot {...eventState(e, today)} />}
        subtitle={<>{e.event_type} · <span className="nowrap">{e.booking_ref}</span></>}
        action={
          <>
            {gone && !more.length ? <Button onClick={whole}>See the whole day</Button> : <Button aria-label="More actions" aria-haspopup="menu" aria-expanded={!!menu} onClick={(x) => setMenu(menu ? null : x.currentTarget)} className="is-square"><Ellipsis size={18} /></Button>}
            {gone && can("events.manage") && <Button onClick={() => start("reinstate")}>Bring back</Button>}
            {!gone && !crowded && can("bookings.add") && <Button onClick={() => start("event")}>{done ? "Edit details" : "Change"}</Button>}
            {finish && <Button variant={owes > 0 ? "secondary" : "primary"} onClick={() => start("complete")}>Mark completed</Button>}
            {!gone && owes > 0 && can("money.collect") && <Button variant="primary" onClick={() => start("collect")}>{!done && e.advances === 0 ? "Take advance" : "Take payment"}</Button>}
            {gone && e.advances > 0 && can("refunds") && <Button variant="primary" onClick={() => start("refund")}>Refund {rs(e.advances)}</Button>}
          </>
        }
      />
      <Menu anchor={menu} open={!!menu} onClose={() => setMenu(null)} place="bottom-end" label="More actions">
        {crowded && can("bookings.add") && <MenuItem onClick={() => start("event")}>Change booking</MenuItem>}
        <MenuItem onClick={whole}>See the whole day</MenuItem>
        {slip && <MenuItem onClick={() => (setMenu(null), window.open(`/print/booking/${e.id}`, "_blank"))}>Print booking slip</MenuItem>}
        {more.map((a) => <MenuItem key={a.flow} onClick={() => start(a.flow)}>{a.label}</MenuItem>)}
      </Menu>
      {held && <HoldStrip e={e} today={today} />}
      <div className={css.layout}>
        <div className="col gap-16">
          <div className="card">
            <dl className={css.place}>
              <div>
                <dt>Date{e.wedding_date && <span className={css.wedding}>Wedding date</span>}</dt>
                <dd>{formatBS(e.event_date)}</dd>
                <dd className="caption">{formatADLong(e.event_date)}</dd>
              </div>
              <div>
                <dt>Time</dt>
                <dd><Time shift={e.shift} held={held} off={gone} /></dd>
                {!gone && <dd className="caption">{days > 1 ? `in ${days} days` : days === 1 ? "tomorrow" : ago(-days)}</dd>}
              </div>
              <div>
                <dt>Hall</dt>
                <dd>{e.hall || "Not chosen"}</dd>
                {!!hall?.capacity && <dd className={`caption ${e.guests > hall.capacity ? css.tight : ""}`}>{e.guests > hall.capacity ? "holds only" : "up to"} {guests(hall.capacity)}</dd>}
              </div>
              <div>
                <dt>Guests</dt>
                <dd className="num">{e.guests ? e.guests.toLocaleString("en-IN") : "Not known"}</dd>
                {e.menu && <dd className="caption">{/menu/i.test(e.menu) ? e.menu : `${e.menu} menu`}</dd>}
              </div>
            </dl>
            <div className={css.money}>
              <Figures className={css.figures}>
                <Figure label={done ? "Billed" : "Agreed"} value={rs(e.billed)} note={changed > 0 ? `${rs(changed)} more than agreed` : changed < 0 ? `${rs(-changed)} less than agreed` : e.vat_amount ? "VAT included" : undefined} />
                <Figure label={gone ? "We hold" : "Paid"} value={rs(gone ? e.advances : e.received)} />
                <Figure label={done ? "Still owes" : gone ? "To collect" : "Left to pay"} value={gone ? "Nothing" : rs(owes)} late={isLate(e, today)} note={writtenOff > 0 ? `${rs(writtenOff)} written off` : undefined} />
              </Figures>
              {!gone && e.billed > 0 && <PaidBar paid={e.received} total={e.billed - writtenOff} />}
              {!done && !gone && !held && past && <Note className={css.note}>The event day has passed. Mark it completed so {rs(e.taxable)} counts as income.</Note>}
              {!done && !gone && !held && !past && e.total === 0 && <Note className={css.note}>No price is written down yet. Press Change to add it.</Note>}
              {gone && e.advances > 0 && <Note className={css.note}>Cancelled with {rs(e.advances)} still held. Refund it, keep it, or do part of each.</Note>}
              {done && e.advances > 0 && <Note className={css.note}>The customer has {rs(e.advances)} of credit with you. You can refund it.</Note>}
            </div>
          </div>
          <Section title={entries.some((x) => x.type !== "collection" && x.type !== "refund") ? "Payments and bills" : "Payments"} count={entries.length || undefined}>
            {entries.map((x) => {
              const inflow = x.type === "collection";
              return (
                <Row key={x.id} onClick={() => panel.entry(x.id)}>
                  <Two top={x.type === "collection" ? `Paid${x.method ? ` by ${x.method}` : ""}` : ENTRY_LABEL[x.type]} bottom={<><Day date={x.entry_date} /> · {x.number}{x.reference && x.reference !== e.booking_ref && ` · ${x.reference}`}</>} />
                  {x.reversed_by && <Dot label="Reversed" />}
                  <Money value={x.type === "refund" ? -x.amount : x.amount} sign={inflow && !x.reversed_by} muted={!!x.reversed_by} className={x.reversed_by ? `text-sm ${css.reversed}` : "text-sm"} />
                </Row>
              );
            })}
            {!entries.length && <Unpaid e={e} open={!gone && owes > 0} />}
          </Section>
        </div>
        <div className="col gap-16">
          <Section title="Price" action={invoice && <Link href={`/print/${invoice.entry_id}`} target="_blank" className="btn btn-ghost btn-sm"><Printer size={14} />Print statement</Link>}>
            <div className={css.body}>
              {e.hall_amount > 0 && <Fact label="Hall rent">{rs(e.hall_amount)}</Fact>}
              {e.catering_amount > 0 && <Fact label={<>Food{e.menu && `, ${e.menu}`}{e.plate_rate > 0 && <span className={`caption ${css.how}`}>{rs(e.plate_rate)} × {guests(e.guests)}</span>}</>}>{rs(e.catering_amount)}</Fact>}
              {e.services.length ? e.services.map((s, i) => <Fact key={i} label={s.name}>{rs(s.amount)}</Fact>) : e.service_amount > 0 && <Fact label="Services">{rs(e.service_amount)}</Fact>}
              {e.discount > 0 && <Fact label="Discount">−{rs(e.discount)}</Fact>}
              {e.vat_amount > 0 && <><div className={css.rule} /><Fact label="Before VAT">{rs(e.taxable)}</Fact><Fact label="VAT">{rs(e.vat_amount)}</Fact></>}
              {e.total > 0 ? <><div className={css.rule} /><Fact strong label="Total">{rs(e.total)}</Fact></> : <p className="text-sm muted">Not agreed yet</p>}
            </div>
          </Section>
          {(e.customer_phone || e.customer_pan || e.notes || others.length > 0) && (
            <Section title="Family">
              {(e.customer_phone || e.customer_pan || e.notes) && (
                <div className={css.body}>
                  {e.customer_phone && <Fact label="Phone"><a href={dial(e.customer_phone)} className="link-btn">{e.customer_phone}</a></Fact>}
                  {e.customer_pan && <Fact label="PAN">{e.customer_pan}</Fact>}
                  {e.notes && <p className={`text-sm muted ${css.notes}`}>{e.notes}</p>}
                </div>
              )}
              {others.map((o) => (
                <Row key={o.id} href={`/events/${o.id}`}>
                  <DateBlock date={o.event_date} today={today} />
                  <Two top={o.event_type} bottom={toBS(o.event_date).year === toBS(today).year ? o.booking_ref : `${toBS(o.event_date).year} · ${o.booking_ref}`} />
                  <Dot {...eventState(o, today)} />
                </Row>
              ))}
            </Section>
          )}
          {documents.length > 0 && (
            <Section title="Papers">
              {documents.map((d) => (
                <Row key={d.id} onClick={() => panel.entry(d.entry_id)}>
                  <FileText size={17} className="faint" />
                  <Two top={d.number} bottom={<>{d.kind === "invoice" ? "Statement" : "Credit note"} · <Day date={d.doc_date} />{d.reason && ` · ${d.reason}`}</>} />
                  <Money value={d.kind === "invoice" ? d.total : -d.total} className="text-sm" />
                </Row>
              ))}
            </Section>
          )}
          <Section title="History">
            <div className={`col gap-12 ${css.history}`}>
              {activity.map((a) => (
                <div key={a.id}>
                  <p className="text-xs">{a.action}<span className="muted"> · <Words text={a.summary} /></span></p>
                  <span className="caption">{a.user_name}, {stamp(a.at)}</span>
                </div>
              ))}
            </div>
          </Section>
        </div>
      </div>
    </>
  );
}

/** Before the first payment: how much the venue asks for */
function Unpaid({ e, open }: { e: EventFull; open: boolean }) {
  const { can } = useSession();
  const panel = usePanel();
  const bp = useGet<PriceList>(can("bookings.add") ? "/price-list" : null, { staleTime: 60_000 }).data?.rules.advance_bp ?? 0;
  const ask = advanceOf(e.total, bp);
  const go = open && can("money.collect");
  return <EmptyState icon={WalletCards} title="No payment yet" hint={go && ask > 0 ? `Your rules ask for ${bp / 100}% in advance: ${rs(ask)}` : undefined} action={go ? <Button onClick={() => panel.record("collect", { event: e, amount: ask || undefined })}>{ask > 0 ? `Take ${rs(ask)}` : "Take advance"}</Button> : undefined} />;
}

/** The date is kept for now: until when, and the ways it can go from here */
function HoldStrip({ e, today }: { e: EventFull; today: string }) {
  const { can } = useSession();
  const panel = usePanel();
  const { save, saving, error } = useSave();
  const over = holdOver(e, today);
  const past = e.event_date <= today;
  const days = e.hold_until ? daysBetween(today, e.hold_until) : null;
  return (
    <div className={`card ${css.hold}`}>
      <div className="grow">
        <p className="text-md strong">{over ? `The hold ended on ${formatBS(e.hold_until!)}` : e.hold_until ? `On hold until ${formatBS(e.hold_until)}` : "On hold"}</p>
        <p className="text-sm muted">{error ? <span className="late" role="alert">{error.message}</span> : over ? "The date is free for other families again. Call them, keep it longer, or let it go." : `${days === null ? "" : days === 0 ? "Today is the last day. " : `${days} ${days === 1 ? "day" : "days"} left. `}${e.total > 0 ? "An advance confirms it." : "Confirm it when the family decides."}`}</p>
      </div>
      {can("bookings.add") && (
        <div className={css.holdActions}>
          <Button disabled={saving} onClick={async () => { if (await save("POST", `/events/${e.id}/confirm`)) panel.done(`${e.customer_name}'s booking is confirmed`); }}>Confirm</Button>
          {!past && <Button onClick={() => panel.record("hold", { event: e })}>Keep longer</Button>}
          <Button onClick={() => panel.record("release", { event: e })}>Let it go</Button>
        </div>
      )}
    </div>
  );
}
