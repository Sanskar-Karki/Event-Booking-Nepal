"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Ellipsis, FileText, PartyPopper, Plus, Printer } from "lucide-react";
import { useSlow } from "@/components/fields";
import { Day, Dot, EmptyState, eventState, Fact, Failed, Figure, Figures, InitialsAvatar, Loading, Money, Note, PageTitle, PaidBar, Row, SearchBox, Section, Two, Views } from "@/components/kit";
import { stamp } from "@/components/record/entry";
import { usePanel, type Flow } from "@/components/record/panel";
import { useSession } from "@/components/session";
import { DataTable, More } from "@/components/table";
import { api, qs, useGet } from "@/lib/api";
import type { EventDetail, EventPage, EventRow, EventView } from "@/lib/types";
import { ago, CUSTOMER_LATE_DAYS, daysBetween } from "@/shared/dates";
import { rs } from "@/shared/money";
import type { Permission } from "@/shared/permissions";
import { ENTRY_LABEL } from "@/shared/types";
import { Button } from "@/ui/button";
import { Menu, MenuItem } from "@/ui/overlay";
import css from "./events.module.css";

/** Pages of 50 that grow as you ask for more */
export function usePaged<P extends { next: string | number | null }>(path: (cursor?: string) => string) {
  return useInfiniteQuery<P, Error>({
    queryKey: ["paged", path()],
    queryFn: ({ pageParam, signal }) => api<P>(path(pageParam as string | undefined), { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.next === null ? undefined : String(last.next)),
    placeholderData: (prev) => prev,
  });
}

/** One part of the address, so Back and sharing a link both work */
export function useParam(name: string, fallback: string): [string, (v: string) => void] {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  return [
    params.get(name) ?? fallback,
    (v) => {
      const q = new URLSearchParams(params);
      if (v === fallback) q.delete(name);
      else q.set(name, v);
      router.replace(`${path}${q.size ? `?${q}` : ""}`, { scroll: false });
    },
  ];
}

// Bookings: what is coming first. Completed and cancelled events are under All. Who owes is on Money.
const VIEWS: { value: EventView; label: string }[] = [
  { value: "upcoming", label: "Coming up" },
  { value: "waiting", label: "To complete" },
  { value: "owing", label: "Still owe" },
  { value: "all", label: "All" },
];
const left = (e: EventRow) => (e.status === "completed" ? e.receivable : e.status === "cancelled" ? 0 : Math.max(0, e.total - e.advances));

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
  const state = (e: EventRow) => eventState(e, today);
  return (
    <>
      <PageTitle title="Bookings" subtitle="What each family agreed, paid and still owes" action={can("events.manage") && <Button icon={<Plus size={16} />} onClick={() => panel.record("event")}>New event</Button>} />
      <div className={css.bar}>
        <Views label="Which events" value={slow ? "all" : (view as EventView)} onChange={(v) => (setQ(""), setView(v))} options={VIEWS.filter((v) => v.value !== "waiting" || view === "waiting" || (can("events.manage") && !!counts?.waiting)).map((v) => ({ ...v, count: v.value === "waiting" || v.value === "owing" || v.value === "upcoming" ? counts?.[v.value] : undefined }))} />
        <SearchBox value={q} onChange={setQ} placeholder="Name, phone or booking" />
      </div>
      {list.error && !list.data ? (
        <Failed error={list.error} retry={() => void list.refetch()} />
      ) : !list.data ? (
        <Loading rows={8} />
      ) : !rows.length ? (
        <div className="card">
          <EmptyState flat icon={PartyPopper} title={slow ? `Nothing found for “${slow}”` : { waiting: "Every past event is completed", owing: "Nobody owes you money" }[view] ?? "No events here"} hint={!slow && view === "owing" ? "Events that are still to come are under Coming up." : undefined} action={!slow && view === "owing" ? <Button onClick={() => setView("upcoming")}>See coming up</Button> : !slow && view === "upcoming" && can("events.manage") ? <Button icon={<Plus size={16} />} onClick={() => panel.record("event")}>New event</Button> : undefined} />
        </div>
      ) : (
        <DataTable<EventRow>
          dim={list.isPlaceholderData}
          rows={rows}
          id={(e) => e.id}
          href={(e) => `/events/${e.id}`}
          cols={[
            { label: "Customer", cell: (e) => <div className="flex items-center gap-12"><InitialsAvatar name={e.customer_name} size={30} /><Two top={e.customer_name} bottom={`${e.event_type} · ${e.booking_ref}`} /></div> },
            { label: "Date", cell: (e) => <Day date={e.event_date} /> },
            { label: "State", cell: (e) => <Dot {...state(e)} />, wide: true },
            { label: "Agreed", right: true, cell: (e) => <Money value={e.billed} /> },
            { label: "Paid", right: true, width: 150, cell: (e) => <Paid e={e} /> },
            { label: "Left", right: true, cell: (e) => <Money value={left(e)} late={isLate(e, today)} /> },
          ]}
          phone={(e) => (
            <>
              <InitialsAvatar name={e.customer_name} size={32} />
              <Two top={e.customer_name} bottom={<>{e.event_type} · <Day date={e.event_date} /></>} />
              <div className="right text-sm">
                {left(e) ? <><Money value={left(e)} late={isLate(e, today)} /><div className="caption">left</div></> : <Dot label={e.status === "cancelled" ? "Cancelled" : "Paid"} tone={e.status === "cancelled" ? "neutral" : "good"} />}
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

function Paid({ e }: { e: EventRow }) {
  return (
    <div>
      <Money value={e.received} />
      <div className="flex justify-end mt-4"><PaidBar paid={e.received} total={e.billed} width={92} /></div>
    </div>
  );
}

// ---------- one event ----------

export function EventDetailView({ id }: { id: string }) {
  const { data, error, refetch } = useGet<EventDetail>(`/events/${id}`, { keep: false });
  const { can, today } = useSession();
  const panel = usePanel();
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  if (error && !data) return <Failed error={error} retry={() => void refetch()} />;
  if (!data) return <Loading title rows={7} />;
  const { event: e, entries, documents, activity } = data;
  const done = e.status === "completed";
  const gone = e.status === "cancelled";
  const past = e.event_date < today;
  const owes = done ? e.receivable : Math.max(0, e.total - e.advances);
  const days = daysBetween(today, e.event_date);
  const changed = e.billed - e.total;
  // whatever was billed and is neither received nor still owed has been given up
  const writtenOff = done ? e.billed - e.received - (e.receivable - e.advances) : 0;
  const actions: { flow: Flow; label: string; perm: Permission; show: boolean }[] = [
    { flow: "event", label: done ? "Edit customer details" : "Edit event and price", perm: "events.manage", show: !gone },
    { flow: "charge", label: "Add extra charge", perm: "events.manage", show: done },
    { flow: "credit", label: "Reduce the bill (credit note)", perm: "refunds", show: done },
    { flow: "refund", label: "Give money back", perm: "refunds", show: e.advances > 0 },
    { flow: "keep", label: "Keep the advance", perm: "refunds", show: gone && e.advances > 0 },
    { flow: "writeoff", label: "Write off what is due", perm: "refunds", show: done && e.receivable > 0 },
    { flow: "undo", label: "Undo completion", perm: "books.reverse", show: done },
    { flow: "cancel", label: "Cancel event", perm: "events.manage", show: !done && !gone },
    { flow: "reinstate", label: "Bring back this event", perm: "events.manage", show: gone },
  ];
  const more = actions.filter((a) => a.show && can(a.perm));
  const start = (flow: Flow) => (setMenu(null), panel.record(flow, { event: e }));
  const state = eventState(e, today);
  // completing, undoing and completing again leaves several bills; only the last one stands
  const invoice = done ? documents.findLast((d) => d.kind === "invoice" && entries.some((x) => x.id === d.entry_id && x.type === "event_income")) : undefined;
  return (
    <>
      <PageTitle
        back={{ href: "/events", label: "Bookings" }}
        title={e.customer_name}
        adornment={<Dot {...state} />}
        subtitle={<>{e.event_type} · <Day date={e.event_date} long ad /> · <span className="nowrap">{e.booking_ref}</span></>}
        action={
          <>
            {more.length > 0 && <Button aria-label="More actions" aria-haspopup="menu" onClick={(x) => setMenu(x.currentTarget)} className={css.square}><Ellipsis size={18} /></Button>}
            {!done && !gone && past && can("events.manage") && <Button variant={owes > 0 ? "secondary" : "primary"} onClick={() => start("complete")}>Mark completed</Button>}
            {!gone && owes > 0 && can("money.collect") && <Button variant="primary" onClick={() => start("collect")}>Take payment</Button>}
            {gone && e.advances > 0 && can("refunds") && <Button variant="primary" onClick={() => start("refund")}>Refund {rs(e.advances)}</Button>}
          </>
        }
      />
      <Menu anchor={menu} open={!!menu} onClose={() => setMenu(null)} place="bottom-end" label="More actions">
        {more.map((a) => <MenuItem key={a.flow} onClick={() => start(a.flow)}>{a.label}</MenuItem>)}
      </Menu>
      <div className={css.layout}>
        <div className="col gap-16">
          <div className="card pad">
            <Figures className={css.figures}>
              <Figure label={done ? "Billed" : "Agreed"} value={rs(e.billed)} note={changed > 0 ? `${rs(changed)} more than agreed` : changed < 0 ? `${rs(-changed)} less than agreed` : e.vat_amount ? "VAT included" : undefined} />
              <Figure label={gone ? "We hold" : "Paid"} value={rs(gone ? e.advances : e.received)} />
              <Figure label={done ? "Still owes" : gone ? "To collect" : "Left to pay"} value={gone ? "Nothing" : rs(owes)} late={isLate(e, today)} note={writtenOff > 0 ? `${rs(writtenOff)} written off` : done && owes > 0 ? `event was ${ago(-days)}` : !done && !gone ? (days > 1 ? `in ${days} days` : days === 1 ? "event is tomorrow" : days === 0 ? "event is today" : `event was ${ago(-days)}`) : undefined} />
            </Figures>
            {!gone && <PaidBar paid={e.received} total={e.billed - writtenOff} />}
            {!done && !gone && past && <Note className={css.note}>The event day has passed. Mark it completed so {rs(e.taxable)} counts as income.</Note>}
            {gone && e.advances > 0 && <Note className={css.note}>Cancelled with {rs(e.advances)} still held. Refund it, keep it, or do part of each.</Note>}
            {done && e.advances > 0 && <Note className={css.note}>The customer has {rs(e.advances)} of credit with you. You can give it back.</Note>}
          </div>
          <Section title="Money" count={entries.length || undefined}>
            {entries.map((x) => {
              const inflow = x.type === "collection";
              return (
                <Row key={x.id} onClick={() => panel.entry(x.id)}>
                  <Two top={x.type === "collection" ? `Paid${x.method ? ` by ${x.method}` : ""}` : ENTRY_LABEL[x.type]} bottom={<><Day date={x.entry_date} /> · {x.number}{x.reference && x.reference !== e.booking_ref && ` · ${x.reference}`}</>} />
                  {x.reversed_by && <Dot label="Reversed" />}
                  <Money value={x.amount} sign={inflow && !x.reversed_by} muted={!!x.reversed_by} className={x.reversed_by ? `text-sm ${css.reversed}` : "text-sm"} />
                </Row>
              );
            })}
            {!entries.length && <EmptyState icon={PartyPopper} title="No money yet" hint="The advance will show here." action={can("money.collect") && !gone ? <Button onClick={() => start("collect")}>Take payment</Button> : undefined} />}
          </Section>
        </div>
        <div className="col gap-16">
          <Section title="Price" action={invoice && <Link href={`/print/${invoice.entry_id}`} target="_blank" className="btn btn-ghost btn-sm"><Printer size={14} />Print statement</Link>}>
            <div className={css.body}>
              {([["Hall rent", e.hall_amount], ["Catering", e.catering_amount], ["Other services", e.service_amount]] as const).filter(([, v]) => v > 0).map(([l, v]) => <Fact key={l} label={l}>{rs(v)}</Fact>)}
              {e.discount > 0 && <Fact label="Discount">−{rs(e.discount)}</Fact>}
              {e.vat_amount > 0 && <><div className={css.rule} /><Fact label="Before VAT">{rs(e.taxable)}</Fact><Fact label="VAT">{rs(e.vat_amount)}</Fact></>}
              <div className={css.rule} />
              <Fact strong label="Total">{rs(e.total)}</Fact>
            </div>
          </Section>
          {(e.customer_phone || e.customer_pan || e.hall || e.shift || e.guests > 0 || e.notes) && <Section title="Customer">
            <div className={css.body}>
              {e.customer_phone && <Fact label="Phone"><a href={`tel:${e.customer_phone}`} className="link-btn">{e.customer_phone}</a></Fact>}
              {e.customer_pan && <Fact label="PAN">{e.customer_pan}</Fact>}
              {e.hall && <Fact label="Hall">{e.hall}</Fact>}
              {e.shift && <Fact label="Time">{e.shift}</Fact>}
              {e.guests > 0 && <Fact label="Guests">{e.guests.toLocaleString("en-IN")}</Fact>}
              {e.notes && <p className={`text-sm muted ${css.notes}`}>{e.notes}</p>}
            </div>
          </Section>}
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
            <div className={`col gap-10 ${css.history}`}>
              {activity.map((a) => (
                <div key={a.id}>
                  <p className="text-xs">{a.action}<span className="muted"> · {a.summary}</span></p>
                  <span className="caption num">{a.user_name}, {stamp(a.at)}</span>
                </div>
              ))}
            </div>
          </Section>
        </div>
      </div>
    </>
  );
}
