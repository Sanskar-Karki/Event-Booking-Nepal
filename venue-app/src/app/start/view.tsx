"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { Door } from "@/components/Door";
import { Choice } from "@/components/fields";
import { InitialsAvatar, Two } from "@/components/kit";
import { PasswordDialog } from "@/components/PasswordDialog";
import { JoinForm, OpenVenueForm, Refused, useArrive } from "@/components/venues";
import css from "@/components/venues.module.css";
import { api } from "@/lib/api";
import type { Me } from "@/lib/types";
import type { Person } from "@/server/core/auth";

export function StartView({ person, venues }: { person: Person; venues: Me["venues"] }) {
  const { busy, error, send } = useArrive("/session/switch-venue");
  const [how, setHow] = useState<"join" | "open">("join");
  const [password, setPassword] = useState(false);
  const any = venues.length > 0;
  return (
    <Door wide>
      <h1 className="h1">{any ? "Choose a venue" : "You are not at a venue yet"}</h1>
      <p className={css.lead}>{any ? "Or add one more to your login" : "Join the one you work at, or open your own"}</p>
      <div className={css.stack}>
        {any && (
          <div className="card card-clip">
            {venues.map((v) => (
              <button key={v.id} type="button" className="list-row" disabled={busy} onClick={() => void send({ tenantId: v.id })}>
                <InitialsAvatar name={v.name} />
                <Two top={v.name} bottom={`${v.city} · ${v.role}`} />
                <ArrowRight size={16} className="faint" />
              </button>
            ))}
          </div>
        )}
        <Refused error={error} />
        <div className="card login-card col gap-16">
          <Choice label="How" quiet value={how} onChange={setHow} options={[{ value: "join", label: "Join with a code" }, { value: "open", label: "Open a new one" }]} />
          {how === "join" ? <JoinForm key="join" /> : <OpenVenueForm key="open" />}
        </div>
      </div>
      <p className="login-foot">
        Signed in as {person.name}, {person.phone}
        <br />
        {person.service && <><Link className="link-btn" href="/platform">All venues</Link>{" · "}</>}
        <button type="button" className="link-btn" onClick={() => setPassword(true)}>Change password</button>
        {" · "}
        <button type="button" className="link-btn" onClick={() => void api("/session/sign-out", { method: "POST", body: {} }).finally(() => window.location.assign("/login"))}>Sign out</button>
      </p>
      {password && <PasswordDialog onClose={() => setPassword(false)} />}
    </Door>
  );
}
