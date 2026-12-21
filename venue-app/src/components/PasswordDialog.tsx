"use client";

import { useState } from "react";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/overlay";
import { useSave } from "@/lib/api";
import { TextInput } from "./fields";
import { Note } from "./kit";
import { toast } from "./Toaster";

/** Change your own password, or (as an owner) set a new one for a member of staff */
export function PasswordDialog({ person, onClose }: { person?: { id: number; name: string }; onClose: () => void }) {
  const { save, saving, error } = useSave();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const differ = again.length > 0 && !next.startsWith(again) && next !== again;
  const submit = async () => {
    const ok = person ? await save("POST", `/staff/${person.id}/password`, { next }) : await save("POST", "/session/change-password", { current, next });
    if (!ok) return;
    toast(person ? `${person.name} has a new password` : "Password changed", { detail: person ? "They are signed out everywhere. Tell them the new one." : "Your other devices are signed out." });
    onClose();
  };
  return (
    <Dialog open onClose={onClose} busy={saving} labelledBy="password-title">
      <form className="dialog-body" onSubmit={(e) => (e.preventDefault(), void submit())}>
        <div>
          <h2 id="password-title" className="h3">{person ? `New password for ${person.name}` : "Change password"}</h2>
          {person && <p className="text-sm muted mt-4">For someone who forgot theirs. Ask them to change it after they sign in.</p>}
        </div>
        {!person && <TextInput label="Password now" type="password" autoComplete="current-password" value={current} onChange={setCurrent} autoFocus error={error?.fields.current} />}
        <TextInput label="New password" hint="8 letters or more" type="password" autoComplete="new-password" value={next} onChange={setNext} autoFocus={!!person} error={error?.fields.next} />
        <TextInput label="New password again" type="password" autoComplete="new-password" value={again} onChange={setAgain} error={differ ? "The two do not match" : undefined} />
        {error && !Object.keys(error.fields).length && <Note bad>{error.message}</Note>}
        <div className="dialog-actions">
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={saving || next.length < 8 || next !== again || (!person && !current)}>Save password</Button>
        </div>
      </form>
    </Dialog>
  );
}
