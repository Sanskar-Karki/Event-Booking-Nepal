"use client";

import { useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { onlyDigits } from "@/shared/digits";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/overlay";
import { Choice, Switchy, TextInput, useRefused } from "./fields";
import { Note } from "./kit";
import { PasswordDialog } from "./PasswordDialog";
import css from "./venues.module.css";

// Coming to a venue: opening one's own, or joining one with a code. Used at sign-up, by people who are not at a
// venue, and from the menu under one's name. Each ends by loading the app afresh, so nothing of the other venue stays.

type Refusal = { message: string; fields: Record<string, string>; code: string };

/** Sends the form, then opens the app at the venue it led to. `busy` stays on until that page is there. */
export function useArrive(path: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Refusal | null>(null);
  const sending = useRef(false);
  const send = async (body: unknown) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      await api(path, { method: "POST", body });
      window.location.assign("/");
    } catch (e) {
      const a = e instanceof ApiError ? e : null;
      setError({ message: (e as Error).message, fields: a?.detail.fields ?? {}, code: a?.code ?? "OFFLINE" });
      setBusy(false);
      sending.current = false;
    }
  };
  return { busy, error, send };
}

export interface VenueDraft {
  venueName: string;
  city: string;
  vatRegistered: boolean;
}
export const NEW_VENUE: VenueDraft = { venueName: "", city: "", vatRegistered: false };

export function VenueFields({ v, set, error, autoFocus }: { v: VenueDraft; set: (x: Partial<VenueDraft>) => void; error: Refusal | null; autoFocus?: boolean }) {
  return (
    <>
      <TextInput label="Name of the venue" value={v.venueName} onChange={(venueName) => set({ venueName })} autoComplete="organization" autoFocus={autoFocus} error={error?.fields.venueName} />
      <TextInput label="City" value={v.city} onChange={(city) => set({ city })} autoComplete="address-level2" error={error?.fields.city} />
      <Switchy on={v.vatRegistered} onChange={(vatRegistered) => set({ vatRegistered })} label="Registered for VAT" hint="Adds VAT to new bookings. It can be changed later" />
    </>
  );
}

/** What went wrong, unless it is already written under a box */
export const Refused = ({ error }: { error: Refusal | null }) => (error && !Object.keys(error.fields).length ? <Note bad>{error.message}</Note> : null);

/** In a dialog the button stands beside Cancel, as in every other one. On a page of its own it has the whole width. */
const Go = ({ cancel, busy, children }: { cancel?: () => void; busy: boolean; children: React.ReactNode }) =>
  cancel ? (
    <div className="dialog-actions">
      <Button variant="ghost" onClick={cancel} disabled={busy}>Cancel</Button>
      {children}
    </div>
  ) : children;

export function OpenVenueForm({ cancel }: { cancel?: () => void }) {
  const { busy, error, send } = useArrive("/session/open-venue");
  const [v, setV] = useState(NEW_VENUE);
  const form = useRefused(error);
  return (
    <form ref={form} noValidate className="col gap-16" onSubmit={(e) => (e.preventDefault(), void send(v))}>
      <VenueFields v={v} set={(x) => setV((was) => ({ ...was, ...x }))} error={error} />
      <Refused error={error} />
      <Go cancel={cancel} busy={busy}><Button type="submit" variant="primary" disabled={busy}>{busy ? "Opening…" : "Open venue"}</Button></Go>
    </form>
  );
}

/** Somebody whose password was given to them by another venue chooses their own on the way */
export function JoinForm({ cancel }: { cancel?: () => void }) {
  const { busy, error, send } = useArrive("/session/join");
  const [code, setCode] = useState("");
  const [choosing, setChoosing] = useState(false);
  const form = useRefused(error);
  // written in two groups, as the owner reads it out
  const digits = onlyDigits(code).slice(0, 8);
  return (
    <>
      <form ref={form} noValidate className="col gap-16" onSubmit={(e) => (e.preventDefault(), void send({ code: digits }))}>
        <TextInput label="Code from the owner" value={digits.replace(/^(\d{4})(\d+)$/, "$1 $2")} onChange={setCode} inputMode="numeric" autoComplete="one-time-code" error={error?.fields.code} help="8 digits. The owner gets it when they add your phone under Settings, Staff" className={css.code} />
        <Refused error={error} />
        <Go cancel={cancel} busy={busy}>
          {error?.code === "OWN_PASSWORD" ? <Button variant="primary" onClick={() => setChoosing(true)}>Choose a password</Button> : <Button type="submit" variant="primary" disabled={busy}>{busy ? "Joining…" : "Join venue"}</Button>}
        </Go>
      </form>
      {choosing && <PasswordDialog onClose={() => setChoosing(false)} onDone={() => void send({ code: digits })} />}
    </>
  );
}

/** From the menu under one's name */
export function AddVenueDialog({ onClose }: { onClose: () => void }) {
  const [how, setHow] = useState<"open" | "join">("open");
  return (
    <Dialog open onClose={onClose} labelledBy="add-venue-title" className={css.steady}>
      <div className="dialog-body">
        <div>
          <h2 id="add-venue-title" className="h3">Add another venue</h2>
          <p className="text-sm muted mt-4">Each venue has its own calendar, staff and books. You change between them at the top of the menu.</p>
        </div>
        <Choice label="How" quiet value={how} onChange={setHow} options={[{ value: "open", label: "Open a new one" }, { value: "join", label: "Join with a code" }]} />
        {how === "open" ? <OpenVenueForm key="open" cancel={onClose} /> : <JoinForm key="join" cancel={onClose} />}
      </div>
    </Dialog>
  );
}
