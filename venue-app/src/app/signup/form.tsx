"use client";

import Link from "next/link";
import { useState } from "react";
import { Contact, Door } from "@/components/Door";
import { TextInput, useRefused } from "@/components/fields";
import { NEW_VENUE, Refused, useArrive, VenueFields } from "@/components/venues";
import css from "@/components/venues.module.css";
import { daysText } from "@/shared/dates";
import { Button } from "@/ui/button";

const Already = () => (
  <p className="login-foot">
    Already have a login? <Link href="/login" className="link-btn">Sign in</Link>
  </p>
);

export function SignUpForm({ days }: { days: number }) {
  const { busy, error, send } = useArrive("/session/sign-up");
  const [v, setV] = useState({ name: "", phone: "", password: "", ...NEW_VENUE });
  const form = useRefused(error);
  const set = (x: Partial<typeof v>) => setV((was) => ({ ...was, ...x })); // a browser may fill in several at once
  return (
    <Door wide>
      <h1 className="h1">Open an account for your venue</h1>
      <p className={css.lead}>Everything works for {daysText(days)}. After that you decide whether to go on.</p>
      <form ref={form} noValidate className="card login-card col gap-20" onSubmit={(e) => (e.preventDefault(), void send(v))}>
        <fieldset className={css.group}>
          <legend>You</legend>
          <TextInput label="Your name" value={v.name} onChange={(name) => set({ name })} autoComplete="name" autoFocus error={error?.fields.name} />
          <TextInput label="Phone" hint="Used to sign in" type="tel" value={v.phone} onChange={(phone) => set({ phone })} autoComplete="username" error={error?.fields.phone} />
          <TextInput label="Password" hint="At least 8 characters" type="password" value={v.password} onChange={(password) => set({ password })} autoComplete="new-password" error={error?.fields.password} />
        </fieldset>
        <fieldset className={css.group}>
          <legend>Your venue</legend>
          <VenueFields v={v} set={set} error={error} />
        </fieldset>
        <Refused error={error} />
        <Button type="submit" variant="primary" size="lg" disabled={busy}>{busy ? "Opening…" : "Open account"}</Button>
      </form>
      <Already />
    </Door>
  );
}

export function SignUpClosed({ contact }: { contact: string }) {
  return (
    <Door>
      <div className="card login-card">
        <h1 className="h3">New accounts are opened by our team</h1>
        <p className="text-sm muted mt-8">{contact ? <>Call or write to us, and we set up your venue with you: <Contact text={contact} /></> : "Get in touch with us, and we set up your venue with you"}</p>
      </div>
      <Already />
    </Door>
  );
}
