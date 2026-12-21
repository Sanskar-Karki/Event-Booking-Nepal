"use client";

import { useState } from "react";
import { Check, CircleAlert, Copy, Ellipsis, KeyRound, Plus } from "lucide-react";
import { Field, Switchy, TextInput } from "@/components/fields";
import { Dot, EmptyState, Failed, InitialsAvatar, Loading, Note, PageTitle, Row, Section, Two, Views } from "@/components/kit";
import { PasswordDialog } from "@/components/PasswordDialog";
import { stamp } from "@/components/record/entry";
import { useSession } from "@/components/session";
import { toast } from "@/components/Toaster";
import { useGet, useSave } from "@/lib/api";
import type { Health, TaxRate, VenueInfo } from "@/lib/types";
import { PERMISSIONS, ROLES, type Role } from "@/shared/permissions";
import { Button, IconButton } from "@/ui/button";
import { Menu, MenuItem } from "@/ui/overlay";
import { useParam } from "./events";
import css from "./settings.module.css";

export function SettingsView() {
  const [tab, setTab] = useParam("tab", "venue");
  const { can } = useSession();
  if (!can("settings.manage")) return <Failed error={new Error("Only the owner can open settings.")} retry={() => window.location.assign("/")} />;
  return (
    <div className={css.page}>
      <PageTitle title="Settings" />
      <div className="mb-16"><Views label="Settings" value={tab} onChange={setTab} options={[{ value: "venue", label: "Venue" }, { value: "tax", label: "Tax rates" }, { value: "staff", label: "Staff" }, { value: "connect", label: "Connections" }, { value: "check", label: "Books check" }]} /></div>
      {tab === "tax" ? <Tax /> : tab === "staff" ? <Staff /> : tab === "connect" ? <Connections /> : tab === "check" ? <BooksCheck /> : <Venue />}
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
  const up = (x: Partial<typeof f>) => set({ ...f, ...x });
  const changed = JSON.stringify(f) !== JSON.stringify(first);
  return (
    <form className="card pad" onSubmit={async (e: React.FormEvent) => { e.preventDefault(); if (await save("PUT", "/venue", f)) toast("Venue saved"); }}>
      <div className={`col ${css.stack}`}>
        <TextInput label="Name" value={f.name} onChange={(name) => up({ name })} error={error?.fields.name} hint="Printed on receipts" />
        <div className={`${css.pair} ${css.stack}`}>
          <TextInput label="Address" value={f.address} onChange={(address) => up({ address })} />
          <TextInput label="City" value={f.city} onChange={(city) => up({ city })} />
          <TextInput label="Phone" value={f.phone} onChange={(phone) => up({ phone })} />
          <TextInput label="PAN or VAT number" value={f.pan} onChange={(pan) => up({ pan })} />
        </div>
        <Switchy on={f.vatRegistered} onChange={(vatRegistered) => up({ vatRegistered })} label="Registered for VAT" hint="Adds VAT to new events and lets you claim VAT on bills" />
        <Field label="When food and drinks are bought on credit">
          <select className="input" value={f.purchasePolicy} onChange={(e) => up({ purchasePolicy: e.target.value as "expense" | "inventory" })} aria-label="Purchases">
            <option value="expense">Count as a cost straight away (simpler)</option>
            <option value="inventory">Keep as stock until it is used</option>
          </select>
        </Field>
        {error && <Note bad>{error.message}</Note>}
        <Button type="submit" variant="primary" disabled={!changed || saving} className={css.start}>{saving ? "Saving…" : "Save changes"}</Button>
      </div>
    </form>
  );
}

function Tax() {
  const { data } = useGet<VenueInfo>("/venue");
  const [edit, setEdit] = useState<TaxRate | "new" | null>(null);
  if (!data) return <Loading rows={3} />;
  const none = !data.taxRates.some((r) => r.kind === "tds");
  return (
    <div className="col gap-16">
      <Section title="Rates" action={edit !== "new" && <Button variant="ghost" size="sm" icon={<Plus size={14} />} onClick={() => setEdit("new")}>Add rate</Button>}>
        {data.taxRates.map((r) => (edit !== "new" && edit?.id === r.id ? <RateForm key={r.id} r={r} onDone={() => setEdit(null)} /> : (
          <Row key={r.id} onClick={() => setEdit(r)}>
            <Two top={r.name} bottom={r.kind === "vat" ? "VAT on sales and bills" : "Tax withheld from payments (TDS)"} />
            <Dot label={!r.active ? "Off" : r.is_default ? "Used by default" : "Available"} tone={r.active ? "good" : "neutral"} />
            <div className={`right text-md num ${css.rate}`}>{r.rate_bp / 100}%</div>
          </Row>
        )))}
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
  const { save, saving, error } = useSave();
  const bp = Math.round(Number(pct) * 100);
  const ok = name.trim().length > 1 && pct !== "" && bp >= 0 && bp <= 10000;
  return (
    <form className={css.inline} onSubmit={async (e: React.FormEvent) => { e.preventDefault(); if (await save(r ? "PUT" : "POST", r ? `/tax-rates/${r.id}` : "/tax-rates", { kind, name, rateBp: bp, isDefault: def, active })) (toast("Rate saved"), onDone()); }}>
      <div className="col gap-12">
        <div className={css.rateGrid}>
          <Field label="Tax"><select className="input" disabled={!!r} value={kind} onChange={(e) => setKind(e.target.value as "vat" | "tds")} aria-label="Tax"><option value="vat">VAT</option><option value="tds">TDS</option></select></Field>
          <TextInput label="Name" value={name} onChange={setName} placeholder="House rent" autoFocus />
          <TextInput label="Percent" value={pct} onChange={(v) => setPct(v.replace(/[^\d.]/g, ""))} />
        </div>
        <Switchy on={def} onChange={setDef} label={kind === "vat" ? "Use on new events and bills" : "Use by default"} />
        {r && <Switchy on={active} onChange={setActive} label="Available" />}
        {error && <Note bad>{error.message}</Note>}
        <div className="flex gap-8"><Button type="submit" variant="primary" size="sm" disabled={!ok || saving}>Save rate</Button><Button variant="ghost" size="sm" onClick={onDone}>Cancel</Button></div>
      </div>
    </form>
  );
}

const SEES: Record<Role, string> = { Owner: "Everything", Manager: "Events, customer payments, reports", "Front desk": "Events and customer payments", Accountant: "The books, reports and closing", Kitchen: "Nothing in accounts" };
function Staff() {
  const { data } = useGet<{ id: number; name: string; phone: string; email: string; role: Role }[]>("/staff");
  const { user } = useSession();
  const { save, saving, error } = useSave();
  const [adding, setAdding] = useState(false);
  const [rights, setRights] = useState(false);
  const [sure, setSure] = useState<number | null>(null);
  const [menu, setMenu] = useState<{ el: HTMLElement; p: { id: number; name: string; role: Role } } | null>(null);
  const [pass, setPass] = useState<{ id: number; name: string } | null>(null);
  const [f, set] = useState({ name: "", phone: "", email: "", role: "Front desk" as Role, password: "" });
  if (!data) return <Loading rows={4} />;
  return (
    <div className="col gap-16">
      <Section title="People" count={data.length} action={!adding && <Button variant="ghost" size="sm" icon={<Plus size={14} />} onClick={() => setAdding(true)}>Add person</Button>}>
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
          <form className={css.inline} onSubmit={async (e: React.FormEvent) => { e.preventDefault(); if (await save("POST", "/staff", f)) (toast(`${f.name} added`), setAdding(false), set({ name: "", phone: "", email: "", role: "Front desk", password: "" })); }}>
            <div className="col gap-12">
              <div className={`${css.pair} gap-12`}>
                <TextInput label="Name" value={f.name} onChange={(name) => set({ ...f, name })} autoFocus error={error?.fields.name} />
                <TextInput label="Phone" hint="Used to sign in" type="tel" value={f.phone} onChange={(phone) => set({ ...f, phone })} error={error?.fields.phone} />
                <Field label="Role"><select className="input" value={f.role} onChange={(e) => set({ ...f, role: e.target.value as Role })} aria-label="Role">{ROLES.map((r) => <option key={r} value={r}>{r}</option>)}</select></Field>
                <TextInput label="First password" hint="8 letters or more" type="password" value={f.password} onChange={(password) => set({ ...f, password })} error={error?.fields.password} />
              </div>
              <p className="text-sm muted">{f.role} sees: {SEES[f.role].toLowerCase()}.</p>
              {error && <Note bad>{error.message}</Note>}
              <div className="flex gap-8"><Button type="submit" variant="primary" size="sm" disabled={saving || f.name.length < 2 || f.phone.length < 7 || f.password.length < 8}>Add person</Button><Button variant="ghost" size="sm" onClick={() => setAdding(false)}>Cancel</Button></div>
            </div>
          </form>
        )}
      </Section>
      <Section title="Who can do what" action={<Button variant="ghost" size="sm" onClick={() => setRights(!rights)}>{rights ? "Hide" : "Show"}</Button>}>
        {rights && (
          <div className={css.scroll}>
            <table className={css.rights}>
              <thead><tr><th />{ROLES.map((r) => <th key={r}>{r}</th>)}</tr></thead>
              <tbody>{Object.entries(PERMISSIONS).map(([k, p]) => <tr key={k}><td>{p.label}</td>{ROLES.map((r) => <td key={r}>{(p.roles as readonly Role[]).includes(r) ? <Check size={15} aria-label="Yes" /> : ""}</td>)}</tr>)}</tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}

function Connections() {
  const { data } = useGet<{ id: number; name: string; hint: string; created_by: string; created_at: string; last_used_at: string | null; revoked_at: string | null }[]>("/api-keys");
  const { save, saving, error } = useSave();
  const [name, setName] = useState("");
  const [key, setKey] = useState<string | null>(null);
  if (!data) return <Loading rows={2} />;
  const live = data.filter((k) => !k.revoked_at);
  return (
    <div className="col gap-16">
      <Section title="Connected systems" count={live.length || undefined}>
        {live.map((k) => (
          <Row key={k.id}>
            <KeyRound size={17} className="faint" />
            <Two top={k.name} bottom={`Key ending ${k.hint} · ${k.last_used_at ? `last used ${stamp(k.last_used_at)}` : "not used yet"}`} />
            <Button variant="ghost" size="sm" disabled={saving} onClick={async () => { if (await save("DELETE", `/api-keys/${k.id}`)) toast(`${k.name} disconnected`); }}>Disconnect</Button>
          </Row>
        ))}
        {!live.length && <EmptyState icon={KeyRound} title="Nothing connected" hint="Your booking system can send bookings and payments here by itself. Create a key and give it to your developer." />}
      </Section>
      {key ? (
        <div className="card pad">
          <p className="text-md strong mb-4">Copy this key now. It is shown only once.</p>
          <div className="flex items-center gap-8">
            <code className={css.key}>{key}</code>
            <Button icon={<Copy size={15} />} onClick={() => void navigator.clipboard?.writeText(key).then(() => toast("Copied"))}>Copy</Button>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setKey(null)} className="mt-8">I have saved it</Button>
        </div>
      ) : (
        <form className="card pad" onSubmit={async (e: React.FormEvent) => { e.preventDefault(); const r = await save<{ key: string }>("POST", "/api-keys", { name }); if (r) (setKey(r.key), setName("")); }}>
          <div className={css.connect}>
            <TextInput label="Connect a system" value={name} onChange={setName} placeholder="Booking system" className="grow" />
            <Button type="submit" variant="primary" disabled={name.trim().length < 2 || saving}>Create key</Button>
          </div>
          {error && <Note bad className="mt-8">{error.message}</Note>}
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
      <div className={css.lead}><p className="text-sm muted">All {data.entries.toLocaleString("en-IN")} transactions, added up again from the first one.</p></div>
      {data.checks.map((c) => (
        <Row key={c.title}>
          <span className={`${css.mark} ${c.ok ? css.ok : css.bad}`}>{c.ok ? <Check size={13} strokeWidth={2.5} /> : <CircleAlert size={14} />}</span>
          <p className="text-sm">{c.title}</p>
        </Row>
      ))}
    </Section>
  );
}
