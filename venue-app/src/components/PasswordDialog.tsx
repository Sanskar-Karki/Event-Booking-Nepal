"use client";

import { useState } from "react";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/overlay";
import { useSave } from "@/lib/api";
import { TextInput, useRefused } from "./fields";
import { Note } from "./kit";
import { toast } from "./Toaster";

/** Change your own password, or (as an owner) set a new one for a member of staff */
export function PasswordDialog({ person, onClose, onDone }: { person?: { id: number; name: string }; onClose: () => void; /** Only after it was changed */ onDone?: () => void }) {
  const { save, saving, error } = useSave();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [asked, setAsked] = useState(0);
  const form = useRefused(error, asked);
  const noCurrent = !person && !current;
  const short = next.length < 8;
  // said while typing as soon as it can no longer become the same, and for a half-typed one when Save is pressed
  const differ = next !== again && (asked > 0 || (again.length > 0 && !next.startsWith(again)));
  const submit = async () => {
    if (noCurrent || short || next !== again) return setAsked(asked + 1);
    const ok = person ? await save("POST", `/staff/${person.id}/password`, { next }) : await save("POST", "/session/change-password", { current, next });
    if (!ok) return;
    toast(person ? `${person.name} has a new password` : "Password changed", { detail: person ? "They are signed out everywhere. Tell them the new one." : "Your other devices are signed out" });
    onClose();
    onDone?.();
  };
  return (
    <Dialog open onClose={onClose} busy={saving} labelledBy="password-title">
      <form ref={form} noValidate className="dialog-body" onSubmit={(e) => (e.preventDefault(), void submit())}>
        <div>
          <h2 id="password-title" className="h3">{person ? `New password for ${person.name}` : "Change password"}</h2>
          {person && <p className="text-sm muted mt-4">For someone who forgot theirs. Ask them to change it after they sign in.</p>}
        </div>
        {!person && <TextInput label="Password now" type="password" autoComplete="current-password" value={current} onChange={setCurrent} autoFocus error={asked && noCurrent ? "Enter the password you use now" : error?.fields.current} />}
        <TextInput label="New password" hint="At least 8 characters" type="password" autoComplete="new-password" value={next} onChange={setNext} autoFocus={!!person} error={asked && short ? "Use at least 8 characters" : error?.fields.next} />
        <TextInput label="New password again" type="password" autoComplete="new-password" value={again} onChange={setAgain} error={differ ? (again ? "The two do not match" : "Type the new password once more") : undefined} />
        {error && !Object.keys(error.fields).length && <Note bad>{error.message}</Note>}
        <div className="dialog-actions">
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={saving}>{saving ? "Saving…" : "Save password"}</Button>
        </div>
      </form>
    </Dialog>
  );
}
