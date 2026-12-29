"use client";

import { useRef, useState } from "react";
import { Check, CircleAlert, Copy, Ellipsis, KeyRound, Minus, Pencil, Plus } from "lucide-react";
import { copyText } from "@/components/copy";
import { Field, Switchy, TextInput, useRefused } from "@/components/fields";
import { Dot, EmptyState, Failed, InitialsAvatar, Loading, Note, PageTitle, Row, Section, Two, Views } from "@/components/kit";
import { PasswordDialog } from "@/components/PasswordDialog";
import { formatBSShort, stamp } from "@/lib/format";
import { useSession } from "@/components/session";
import { toast } from "@/components/Toaster";
import { useGet, useSave } from "@/lib/api";
import { useParam } from "@/lib/param";
import type { Added, Health, Invitation, TaxRate, VenueInfo } from "@/lib/types";
import { addDays, todayNepal } from "@/shared/dates";
import { latinDigits } from "@/shared/digits";
import { PERMISSIONS, ROLES, roleCan, type Permission, type Role } from "@/shared/permissions";
import { Button, IconButton } from "@/ui/button";
import { Dialog, Menu, MenuItem } from "@/ui/overlay";
import { HallsAndPrices } from "./halls";
import { PlanTab } from "./plan";
import css from "./settings.module.css";

export function SettingsView() {
  const [tab, setTab] = useParam("tab", "venue");
  return (
    <div className={css.page}>
      <PageTitle title="Settings" />
      <div className="mb-16"><Views label="Settings" value={tab} onChange={setTab} options={[{ value: "venue", label: "Venue" }, { value: "halls", label: "Halls and prices" }, { value: "staff", label: "Staff" }, { value: "tax", label: "Tax rates" }, { value: "connect", label: "Connections" }, { value: "check", label: "Books check" }, { value: "plan", label: "Plan" }]} /></div>
      {tab === "halls" ? <HallsAndPrices /> : tab === "tax" ? <Tax /> : tab === "staff" ? <Staff /> : tab === "connect" ? <Connections /> : tab === "check" ? <BooksCheck /> : tab === "plan" ? <PlanTab /> : <Venue />}
    </div>
  );
}

function Venue() {
  const { data } = useGet<VenueInfo>("/venue");
  return data ? <VenueForm v={data.venue} /> : <Loading rows={4} />;
}
function VenueForm({ v }: { v: VenueInfo["venue"] }) {
  const first = { name: v.name, address: v.address, city: v.city, phone: v.phone, pan: v.pan, vatRegistered: v.vat_registered, purchasePolicy: v.purchase_policy };
  const [f, set] = useState(first);
  const { save, saving, error } = useSave();
  const form = useRefused(error);
  const up = (x: Partial<typeof f>) => set({ ...f, ...x });
  const changed = JSON.stringify(f) !== JSON.stringify(first);
  return (
    <form ref={form} noValidate className="card pad" onSubmit={async (e: React.FormEvent) => { e.preventDefault(); if (await save("PUT", "/venue", f)) toast("Venue saved"); }}>
      <div className={`col ${css.stack}`}>
        <TextInput label="Name" value={f.name} onChange={(name) => up({ name })} error={error?.fields.name} help="Printed on receipts and booking slips" />
        <div className={`${css.pair} ${css.stack}`}>
          <TextInput label="Address" value={f.address} onChange={(address) => up({ address })} error={error?.fields.address} />
          <TextInput label="City" value={f.city} onChange={(city) => up({ city })} error={error?.fields.city} />
          <TextInput label="Phone" type="tel" value={f.phone} onChange={(phone) => up({ phone })} error={error?.fields.phone} />
          <TextInput label="PAN or VAT number" value={f.pan} onChange={(pan) => up({ pan })} error={error?.fields.pan} />
        </div>
        <Switchy on={f.vatRegistered} onChange={(vatRegistered) => up({ vatRegistered })} label="Registered for VAT" hint="Adds VAT to new events and lets you claim VAT on bills" />
        <Field label="When food and drinks are bought on credit">
          <select className="input" value={f.purchasePolicy} onChange={(e) => up({ purchasePolicy: e.target.value as "expense" | "inventory" })} aria-label="Purchases">
            <option value="expense">Count as a cost straight away (simpler)</option>
            <option value="inventory">Keep as stock until it is used</option>
          </select>
        </Field>
        {general(error) && <Note bad>{general(error)}</Note>}
        <Button type="submit" variant="primary" disabled={!changed || saving} className={css.start}>{saving ? "Saving…" : "Save changes"}</Button>
      </div>
    </form>
  );
}

/** A problem that belongs to one box is written under that box; anything else stands above the buttons */
const general = (error: { message: string; fields: Record<string, string> } | null) => (error && !Object.keys(error.fields).length ? error.message : null);

function Tax() {
  const { data } = useGet<VenueInfo>("/venue");
  const [edit, setEdit] = useState<TaxRate | "new" | null>(null);
  if (!data) return <Loading rows={3} />;
  const none = !data.taxRates.some((r) => r.kind === "tds");
  return (
    <div className="col gap-16">
      <Section title="Rates" action={<Button variant="ghost" size="sm" className={edit === "new" ? "is-away" : ""} icon={<Plus size={14} />} onClick={() => setEdit("new")}>Add rate</Button>}>
        {data.taxRates.map((r) => {
          if (edit !== "new" && edit?.id === r.id) return <RateForm key={r.id} r={r} onDone={() => setEdit(null)} />;
          // most rates are simply there to choose; only the usual one and one that is off need a word
          const state = !r.active ? "Off" : r.is_default ? "Used by default" : "";
          return (
            <Row key={r.id} onClick={() => setEdit(r)}>
              <Two top={r.name} bottom={<>{r.kind === "vat" ? "On sales and bills" : "Withheld as TDS"}{state && <span className="only-phone"> · {state}</span>}</>} />
              {state && <Dot className="hide-phone" label={state} tone={r.active ? "good" : "neutral"} />}
              <div className={`right text-sm num ${css.rate}`}>{r.rate_bp / 100}%</div>
              <Pencil size={14} className="faint" aria-label="Edit" />
            </Row>
          );
        })}
        {edit === "new" && <RateForm onDone={() => setEdit(null)} />}
      </Section>
      {none && <Note>TDS rates depend on what you pay for and who you pay, and change with each budget. Ask your accountant for yours, then add them here.</Note>}
      <Note>A new rate is used from now on. Earlier bills keep the rate they were made with.</Note>
    </div>
  );
}
function RateForm({ r, onDone }: { r?: TaxRate; onDone: () => void }) {
  const [kind, setKind] = useState<"vat" | "tds">(r?.kind ?? "tds");
  const [name, setName] = useState(r?.name ?? "");
  const [pct, setPct] = useState(r ? String(r.rate_bp / 100) : "");
  const [active, setActive] = useState(r?.active ?? true);
  const [def, setDef] = useState(r?.is_default ?? false);
  const [asked, setAsked] = useState(0);
  const { save, saving, error } = useSave();
  const form = useRefused(error, asked);
  const bp = Math.round(Number(pct) * 100);
  const noName = name.trim().length < 2;
  // an empty box would be saved as 0%
  const noRate = pct.trim() === "" || Number.isNaN(bp);
  return (
    <form
      ref={form}
      noValidate
      className={css.inline}
      onSubmit={async (e: React.FormEvent) => {
        e.preventDefault();
        if (noName || noRate) return setAsked(asked + 1);
        if (await save(r ? "PUT" : "POST", r ? `/tax-rates/${r.id}` : "/tax-rates", { kind, name, rateBp: bp, isDefault: def, active })) (toast(`${name.trim()} saved`), onDone());
      }}
    >
      <div className="col gap-12">
        <div className={css.rateGrid}>
          <Field label="Tax"><select className="input" disabled={!!r} value={kind} onChange={(e) => setKind(e.target.value as "vat" | "tds")} aria-label="Tax"><option value="vat">VAT</option><option value="tds">TDS</option></select></Field>
          <TextInput label="Name" value={name} onChange={setName} placeholder={kind === "vat" ? "VAT 13%" : "House rent"} autoFocus error={asked && noName ? "Enter a name" : error?.fields.name} />
          <TextInput label="Percent" inputMode="decimal" value={pct} onChange={(v) => setPct(latinDigits(v).replace(/[^\d.]/g, ""))} error={asked && noRate ? "Enter the percent" : error?.fields.rateBp} />
        </div>
        <Switchy on={def} onChange={setDef} label={kind === "vat" ? "Use on new events and bills" : "Use by default"} />
        {r && <Switchy on={active} onChange={setActive} label="Available" />}
        {general(error) && <Note bad>{general(error)}</Note>}
        <div className="flex gap-8"><Button type="submit" variant="primary" size="sm" disabled={saving}>{saving ? "Saving…" : r ? "Save rate" : "Add rate"}</Button><Button variant="ghost" size="sm" onClick={onDone}>Cancel</Button></div>
      </div>
    </form>
  );
}

const SEES: Record<Role, string> = { Owner: "Everything", Manager: "Bookings, customer payments and reports", "Front desk": "Bookings and customer payments", Accountant: "Bookings, the books, reports and closing", Kitchen: "The calendar: what to cook and for how many, without prices" };
function Staff() {
  const { data } = useGet<{ id: number; name: string; phone: string; email: string; role: Role }[]>("/staff");
  const waiting = useGet<Invitation[]>("/invitations").data ?? [];
  const { user } = useSession();
  const { save, saving, error } = useSave();
  const form = useRefused(error);
  const [invited, setInvited] = useState<Invited | null>(null);
  const [adding, setAdding] = useState(false);
  const [rights, setRights] = useState(false);
  const [sure, setSure] = useState<number | null>(null);
  const [menu, setMenu] = useState<{ el: HTMLElement; p: { id: number; name: string; role: Role } } | null>(null);
  const [pass, setPass] = useState<{ id: number; name: string } | null>(null);
  const [f, set] = useState({ name: "", phone: "", email: "", role: "Front desk" as Role, password: "" });
  if (!data) return <Loading rows={4} />;
  return (
    <div className="col gap-16">
      <Section title="People" count={data.length} action={<Button variant="ghost" size="sm" className={adding ? "is-away" : ""} icon={<Plus size={14} />} onClick={() => setAdding(true)}>Add person</Button>}>
        {data.map((p) => (
          <Row key={p.id} className={css.person}>
            <InitialsAvatar name={p.name} />
            <Two top={p.id === user.id ? `${p.name} (you)` : p.name} bottom={p.phone} />
            {p.id === user.id ? <p className="text-sm muted">{p.role}</p> : sure === p.id ? (
              <div className="flex gap-4"><Button variant="ghost" size="sm" onClick={() => setSure(null)}>Keep</Button><Button size="sm" disabled={saving} onClick={async () => { if (await save("DELETE", `/staff/${p.id}`)) toast(`${p.name} can no longer open this venue`); setSure(null); }}>Remove access</Button></div>
            ) : (
              <div className={css.tools}>
                <select className={`input ${css.role}`} value={p.role} disabled={saving} onChange={async (e) => { const role = e.target.value; if (await save("PUT", `/staff/${p.id}`, { role })) toast(`${p.name} is now ${role}`); }} aria-label={`Role of ${p.name}`}>{ROLES.map((r) => <option key={r} value={r}>{r}</option>)}</select>
                <IconButton small label={`More for ${p.name}`} aria-haspopup="menu" onClick={(e) => setMenu({ el: e.currentTarget, p })}><Ellipsis size={17} /></IconButton>
              </div>
            )}
          </Row>
        ))}
        <Menu anchor={menu?.el ?? null} open={!!menu} onClose={() => setMenu(null)} place="bottom-end" label={menu ? `More for ${menu.p.name}` : undefined}>
          {menu?.p.role !== "Owner" && <MenuItem onClick={() => (setPass(menu!.p), setMenu(null))}>Set a new password</MenuItem>}
          <MenuItem onClick={() => (setSure(menu!.p.id), setMenu(null))}>Remove from this venue</MenuItem>
        </Menu>
        {pass && <PasswordDialog person={pass} onClose={() => setPass(null)} />}
        {error && !adding && <div className={css.error}><Note bad>{error.message}</Note></div>}
        {adding && (
          <form ref={form} noValidate className={css.inline} onSubmit={async (e: React.FormEvent) => {
            e.preventDefault();
            const r = await save<Added>("POST", "/staff", f);
            if (!r) return;
            if (r.invited) setInvited(r);
            else toast(`${f.name.trim()} added`, { detail: "Tell them their first password. They can change it under their name." });
            setAdding(false);
            set({ name: "", phone: "", email: "", role: "Front desk", password: "" });
          }}>
            <div className="col gap-12">
              <div className={`${css.pair} gap-12`}>
                <TextInput label="Name" value={f.name} onChange={(name) => set({ ...f, name })} autoFocus error={error?.fields.name} />
                <TextInput label="Phone" hint="Used to sign in" type="tel" value={f.phone} onChange={(phone) => set({ ...f, phone })} error={error?.fields.phone} />
                <Field label="Role"><select className="input" value={f.role} onChange={(e) => set({ ...f, role: e.target.value as Role })} aria-label="Role">{ROLES.map((r) => <option key={r} value={r}>{r}</option>)}</select></Field>
                <TextInput label="First password" hint="At least 8 characters" type="password" autoComplete="new-password" value={f.password} onChange={(password) => set({ ...f, password })} error={error?.fields.password} />
              </div>
              <p className="text-sm muted">{f.role} sees: {SEES[f.role][0].toLowerCase() + SEES[f.role].slice(1)}</p>
              {general(error) && <Note bad>{general(error)}</Note>}
              <div className="flex gap-8"><Button type="submit" variant="primary" size="sm" disabled={saving}>{saving ? "Saving…" : "Add person"}</Button><Button variant="ghost" size="sm" onClick={() => setAdding(false)}>Cancel</Button></div>
            </div>
          </form>
        )}
      </Section>
      {waiting.length > 0 && (
        <Section title="Invited" count={waiting.length}>
          {waiting.map((i) => (
            <Row key={i.id} className={css.person}>
              <InitialsAvatar name={i.name} />
              <Two top={i.name} bottom={`${i.phone} · ${i.role} · ${i.over ? "their code has run out" : "has not typed the code yet"}`} />
              <div className={css.tools}>
                <Button variant="ghost" size="sm" disabled={saving} onClick={async () => { const r = await save<Invited>("POST", `/invitations/${i.id}/code`); if (r) setInvited(r); }}>New code</Button>
                <Button variant="ghost" size="sm" disabled={saving} onClick={async () => { if (await save("DELETE", `/invitations/${i.id}`)) toast(`The invitation of ${i.name} is withdrawn`); }}>Withdraw</Button>
              </div>
            </Row>
          ))}
        </Section>
      )}
      {invited && <CodeDialog of={invited} onClose={() => setInvited(null)} />}
      <Section title="Who can do what" action={<Button variant="ghost" size="sm" onClick={() => setRights(!rights)}>{rights ? "Hide" : "Show"}</Button>}>
        {rights && <Rights />}
      </Section>
    </div>
  );
}
type Invited = Extract<Added, { invited: true }>;
/** The code for somebody who already has a login. It is not kept anywhere, so this is the only time it can be read. */
function CodeDialog({ of, onClose }: { of: Invited; onClose: () => void }) {
  const code = of.code.replace(/^(\d{4})/, "$1 ");
  const shown = useRef<HTMLDivElement>(null);
  return (
    <Dialog open onClose={onClose} labelledBy="code-title">
      <div className="dialog-body">
        <div>
          <h2 id="code-title" className="h3">{of.name} already has a login</h2>
          <p className="text-sm muted mt-4">So they join with a code. Give it to them yourself, not through somebody else. It works once, until {formatBSShort(addDays(todayNepal(), of.days))}.</p>
        </div>
        <div ref={shown} className={css.code}>{code}</div>
        <ol className={css.steps}>
          <li>They sign in with {of.phone} and their own password</li>
          <li>Under their name they choose “Add another venue”, then “Join with a code”</li>
          <li>They type the code and are here as {of.role}</li>
        </ol>
        <div className="dialog-actions">
          <Button icon={<Copy size={15} />} onClick={() => void copyText(code, shown.current!, "Code copied")}>Copy code</Button>
          <Button variant="primary" onClick={onClose} data-autofocus>Done</Button>
        </div>
      </div>
    </Dialog>
  );
}

/** What each role may do: side by side, or on a phone one role at a time */
function Rights() {
  const [role, setRole] = useState<Role>("Front desk");
  const all = Object.keys(PERMISSIONS) as Permission[];
  return (
    <>
      <table className={`hide-phone ${css.rights}`}>
        <thead><tr><th scope="col"><span className="sr-only">May</span></th>{ROLES.map((r) => <th key={r} scope="col">{r}</th>)}</tr></thead>
        <tbody>{all.map((k) => <tr key={k}><th scope="row">{PERMISSIONS[k].label}</th>{ROLES.map((r) => <td key={r}>{roleCan(r, k) ? <Check size={15} aria-label="Yes" /> : <span className="sr-only">No</span>}</td>)}</tr>)}</tbody>
      </table>
      <div className="only-phone">
        <div className={css.ofRole}><select className="input" value={role} onChange={(e) => setRole(e.target.value as Role)} aria-label="Role">{ROLES.map((r) => <option key={r} value={r}>{r}</option>)}</select></div>
        <ul className={css.may}>{all.map((k) => <li key={k} className={roleCan(role, k) ? undefined : "muted"}>{roleCan(role, k) ? <Check size={16} aria-label="May" /> : <Minus size={16} aria-label="May not" />}<span>{PERMISSIONS[k].label}</span></li>)}</ul>
      </div>
    </>
  );
}

function Connections() {
  const { data } = useGet<{ id: number; name: string; hint: string; created_by: string; created_at: string; last_used_at: string | null; revoked_at: string | null }[]>("/api-keys");
  const { save, saving, error } = useSave();
  const [name, setName] = useState("");
  const [key, setKey] = useState<string | null>(null);
  const [sure, setSure] = useState<number | null>(null);
  const shown = useRef<HTMLElement>(null);
  const form = useRefused(error);
  if (!data) return <Loading rows={2} />;
  const live = data.filter((k) => !k.revoked_at);
  return (
    <div className="col gap-16">
      <Section title="Connected systems" count={live.length || undefined}>
        {live.map((k) => (
          <Row key={k.id}>
            <KeyRound size={17} className="faint" />
            <Two top={k.name} bottom={sure === k.id ? "Its key stops working at once" : `Key ending ${k.hint} · ${k.last_used_at ? `last used ${stamp(k.last_used_at)}` : "not used yet"}`} />
            {sure === k.id ? (
              <div className="flex gap-4"><Button variant="ghost" size="sm" onClick={() => setSure(null)}>Keep</Button><Button size="sm" disabled={saving} onClick={async () => { if (await save("DELETE", `/api-keys/${k.id}`)) toast(`${k.name} disconnected`); setSure(null); }}>Disconnect</Button></div>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setSure(k.id)}>Disconnect</Button>
            )}
          </Row>
        ))}
        {!live.length && <EmptyState icon={KeyRound} title="Nothing connected" hint="Your website or another system can send bookings and payments here by itself. Create a key and give it to your developer." />}
      </Section>
      {key ? (
        <div className="card pad">
          <p className="text-md strong mb-4">Copy this key now. It is shown only once.</p>
          <div className="flex items-center gap-8">
            <code ref={shown} className={css.key}>{key}</code>
            <Button icon={<Copy size={15} />} onClick={() => void copyText(key, shown.current!, "Key copied")}>Copy</Button>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setKey(null)} className="mt-8">I have saved it</Button>
        </div>
      ) : (
        <form ref={form} noValidate className="card pad" onSubmit={async (e: React.FormEvent) => { e.preventDefault(); const r = await save<{ key: string }>("POST", "/api-keys", { name }); if (r) (setKey(r.key), setName("")); }}>
          <div className={css.connect}>
            <TextInput label="Connect a system" value={name} onChange={setName} placeholder="Our website" className="grow" error={error?.fields.name} />
            <Button type="submit" variant="primary" disabled={saving}>Create key</Button>
          </div>
          {general(error) && <Note bad className="mt-8">{general(error)}</Note>}
        </form>
      )}
    </div>
  );
}

function BooksCheck() {
  const { data, error, refetch, isFetching } = useGet<Health>("/reports/health", { staleTime: 0 });
  if (error) return <Failed error={error} retry={() => void refetch()} />;
  if (!data) return <Loading rows={5} />;
  return (
    <Section title={data.ok ? "The books are sound" : "Something does not add up"} action={<Button variant="ghost" size="sm" disabled={isFetching} onClick={() => void refetch()}>{isFetching ? "Checking…" : "Check again"}</Button>}>
      <div className={css.lead}><p className="text-sm muted">All {data.entries.toLocaleString("en-IN")} transactions, added up again from the first one</p></div>
      {data.checks.map((c) => (
        <Row key={c.title}>
          <span className={`${css.mark} ${c.ok ? css.ok : css.bad}`}>{c.ok ? <Check size={13} strokeWidth={2.5} /> : <CircleAlert size={14} />}</span>
          <p className="text-sm">{c.title}</p>
        </Row>
      ))}
    </Section>
  );
}
