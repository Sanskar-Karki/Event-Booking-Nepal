"use client";

import { Building2, Copy, Plus, SearchX } from "lucide-react";
import { useRef, useState } from "react";
import { copyText } from "@/components/copy";
import { TextInput, useRefused } from "@/components/fields";
import { Dot, EmptyState, Failed, Loading, PageTitle, SearchBox, Two, Views } from "@/components/kit";
import { DataTable } from "@/components/table";
import { NEW_VENUE, Refused, VenueFields } from "@/components/venues";
import { useGet, useSave } from "@/lib/api";
import { formatBS, formatBSShort } from "@/lib/format";
import { useParam } from "@/lib/param";
import type { Plan, ServiceList, ServiceVenue } from "@/lib/types";
import { ago, daysBetween, inDays, todayNepal } from "@/shared/dates";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/overlay";
import { planState } from "./plan";
import css from "./platform.module.css";

/** From so many days before the end somebody should call the owner */
const SOON = 14;

export const planOf = (v: ServiceVenue): Plan => ({ kind: v.plan, until: v.plan_until, paused: !!v.paused_at, open: v.open });
/** The day in Nepal on which something was saved */
export const dayOf = (at: string) => todayNepal(new Date(at));
const left = (v: ServiceVenue, today: string) => (v.plan_until ? daysBetween(today, v.plan_until) : Infinity);
/** "until 5 Magh, in 8 days", and with the year when it is far away */
const untilWords = (v: ServiceVenue, today: string) => {
  if (!v.plan_until) return "no end";
  const n = left(v, today);
  return n < 0 ? `ended ${ago(-n)}` : n > 60 ? `until ${formatBS(v.plan_until)}` : `until ${formatBSShort(v.plan_until)}, ${inDays(n)}`;
};

const LISTS: { value: string; label: string; none: string; has: (v: ServiceVenue, today: string) => boolean; order?: (a: ServiceVenue, b: ServiceVenue) => number }[] = [
  { value: "all", label: "All", none: "No venues yet", has: () => true },
  { value: "trial", label: "On trial", none: "Nobody is on trial", has: (v) => v.open && v.plan === "trial" },
  { value: "soon", label: "Ending soon", none: `Nothing ends in the next ${SOON} days`, has: (v, today) => v.open && left(v, today) <= SOON, order: (a, b) => a.plan_until!.localeCompare(b.plan_until!) },
  { value: "ended", label: "Ended", none: "Nobody's time has run out", has: (v) => !v.open && !v.paused_at, order: (a, b) => b.plan_until!.localeCompare(a.plan_until!) },
  { value: "paused", label: "Paused", none: "No venue is paused", has: (v) => !!v.paused_at },
];

export function VenuesView() {
  const [view, setView] = useParam("view", "all");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const { data, error, refetch } = useGet<ServiceList>("/service/venues");
  if (error && !data) return <Failed title="Venues" error={error} retry={() => void refetch()} />;
  if (!data) return <Loading title rows={8} />;
  const { today, venues } = data;
  const list = LISTS.find((l) => l.value === view) ?? LISTS[0];
  const words = q.trim().toLowerCase();
  const rows = venues.filter((v) => list.has(v, today) && [v.name, v.city, v.phone, v.owner_name, v.owner_phone].some((x) => x?.toLowerCase().includes(words)));
  if (list.order) rows.sort(list.order);
  const used = (v: ServiceVenue) => (v.last_entry ? ago(daysBetween(dayOf(v.last_entry), today)) : "not yet");
  return (
    <>
      <PageTitle title="Venues" subtitle="Everybody who uses Sewa, and until when their plan runs" action={<Button variant="primary" icon={<Plus size={16} />} onClick={() => setAdding(true)}>Add venue</Button>} />
      <div className="filters">
        <Views label="Venues" value={list.value} onChange={setView} options={LISTS.map((l) => ({ value: l.value, label: l.label, count: venues.filter((v) => l.has(v, today)).length }))} />
        <SearchBox value={q} onChange={setQ} placeholder="Venue, city, owner or phone" />
      </div>
      {rows.length ? (
        <DataTable
          rows={rows}
          id={(v) => v.id}
          href={(v) => `/platform/${v.id}`}
          cols={[
            { label: "Venue", cell: (v) => <Two top={v.name} bottom={v.city} />, width: "30%" },
            { label: "Owner", cell: (v) => <Two top={v.owner_name ?? "Nobody"} bottom={v.owner_phone} />, width: "24%" },
            { label: "Plan", cell: (v) => <><Dot {...planState(planOf(v))} /><div className="caption nowrap">{untilWords(v, today)}</div></> },
            { label: "Opened", from: 910, cell: (v) => <span className="nowrap">{formatBS(dayOf(v.created_at))}</span> },
            { label: "Last used", from: 840, cell: (v) => <span className={v.last_entry ? "nowrap" : "nowrap muted"}>{used(v)}</span> },
            { label: "Bookings", right: true, cell: (v) => v.bookings.toLocaleString("en-IN") },
          ]}
          phone={(v) => (
            <>
              <Two top={v.name} bottom={[v.city, v.owner_name].filter(Boolean).join(" · ")} />
              <div className="right"><Dot {...planState(planOf(v))} /><div className="caption">{untilWords(v, today)}</div></div>
            </>
          )}
        />
      ) : (
        <div className="card">
          {words ? <EmptyState flat icon={SearchX} title={`Nothing found for “${q.trim()}”`} action={<Button onClick={() => setQ("")}>Clear the search</Button>} /> : <EmptyState flat icon={Building2} title={list.none} />}
        </div>
      )}
      {adding && <AddVenue onClose={() => setAdding(false)} />}
    </>
  );
}

/** For an owner on the phone who would rather not do it themself */
function AddVenue({ onClose }: { onClose: () => void }) {
  const { save, saving, error } = useSave();
  const form = useRefused(error);
  const [v, setV] = useState({ name: "", phone: "", ...NEW_VENUE });
  const [made, setMade] = useState<string | null>(null);
  const set = (x: Partial<typeof v>) => setV((was) => ({ ...was, ...x }));
  if (made)
    return (
      <Dialog open onClose={onClose} labelledBy="made-title">
        <div className="dialog-body">
          <div>
            <h2 id="made-title" className="h3">{v.venueName.trim()} is open</h2>
            <p className="text-sm muted mt-4">Read this to {v.name.trim()}. It is shown only now, and they should choose their own after signing in.</p>
          </div>
          <Secret phone={v.phone.trim()} password={made} onDone={onClose} />
        </div>
      </Dialog>
    );
  return (
    <Dialog open onClose={onClose} busy={saving} labelledBy="add-title">
      <form
        ref={form}
        noValidate
        className="dialog-body"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await save<{ password: string }>("POST", "/service/venues", v);
          if (r) setMade(r.password);
        }}
      >
        <div>
          <h2 id="add-title" className="h3">Add venue</h2>
          <p className="text-sm muted mt-4">For an owner who would rather not sign up alone. It starts with a trial.</p>
        </div>
        <div className={css.pair}>
          <TextInput label="Owner" value={v.name} onChange={(name) => set({ name })} autoFocus autoComplete="off" error={error?.fields.name} />
          <TextInput label="Phone" hint="Used to sign in" type="tel" value={v.phone} onChange={(phone) => set({ phone })} autoComplete="off" error={error?.fields.phone} />
        </div>
        <VenueFields v={v} set={set} error={error} />
        <Refused error={error} />
        <div className="dialog-actions">
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={saving}>{saving ? "Adding…" : "Add venue"}</Button>
        </div>
      </form>
    </Dialog>
  );
}

/** A password to be read out over the phone: the end of a dialog, with its buttons */
export function Secret({ phone, password, onDone }: { phone: string; password: string; onDone: () => void }) {
  const shown = useRef<HTMLDivElement>(null);
  return (
    <>
      <div>
        <p className="text-sm mb-8">Signs in with {phone} and this password</p>
        <div ref={shown} className={css.secret}>{password}</div>
      </div>
      <div className="dialog-actions">
        <Button icon={<Copy size={15} />} onClick={() => void copyText(password, shown.current!, "Password copied")}>Copy password</Button>
        <Button variant="primary" onClick={onDone} data-autofocus>Done</Button>
      </div>
    </>
  );
}
