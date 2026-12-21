"use client";

import { useState } from "react";
import { Button } from "@/ui/button";
import { ArrowRight } from "lucide-react";
import { api } from "@/lib/api";
import { InitialsAvatar, Note } from "@/components/kit";
import { Field } from "@/components/fields";

const DEMO = [
  { name: "Krishna Shrestha", role: "Owner", sees: "Everything, both venues", phone: "9851000001" },
  { name: "Bishnu Adhikari", role: "Accountant", sees: "The books, both venues", phone: "9851000004" },
  { name: "Ram Bahadur Thapa", role: "Manager", sees: "Events and reports", phone: "9851000002" },
  { name: "Sabina Gurung", role: "Front desk", sees: "Events and payments only", phone: "9851000003" },
];

export function LoginForm({ demo }: { demo: boolean }) {
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  async function go(who: string, pass: string) {
    setBusy(who);
    setError("");
    try {
      await api("/session/sign-in", { method: "POST", body: { login: who, password: pass } });
      const next = new URLSearchParams(window.location.search).get("next") ?? "/";
      // only paths inside this app; anything else could send the person to a look-alike site
      window.location.assign(/^\/(?![/\\])/.test(next) ? next : "/");
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  }
  return (
    <main className="login">
      <div className="login-box">
        <div className="login-brand">
          <Mark size={28} />
          <span>
            Sewa <span className="logo-sub">for Business</span>
          </span>
        </div>
        <div className="card login-card">
          <h1 className="h3 mb-16">Sign in</h1>
          <form className="col gap-16" onSubmit={(e) => (e.preventDefault(), void go(login, password))}>
            <Field label="Phone or email" htmlFor="login">
              <input id="login" className="input" value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" autoFocus />
            </Field>
            <Field label="Password" htmlFor="password">
              <input id="password" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
            </Field>
            {error && <Note bad>{error}</Note>}
            <Button type="submit" variant="primary" size="lg" disabled={!login || !password || !!busy}>
              {busy && busy === login ? "Signing in…" : "Sign in"}
            </Button>
          </form>
        </div>
        {demo && (
          <div className="demo-list">
            <p className="text-sm muted mb-8">Sample venue. Look around as:</p>
            <div className="card card-clip">
              {DEMO.map((d) => (
                <button key={d.phone} type="button" className="list-row" disabled={!!busy} style={{ opacity: busy && busy !== d.phone ? 0.5 : 1 }} onClick={() => void go(d.phone, "mandap-demo")}>
                  <InitialsAvatar name={d.name} size={30} />
                  <span className="two">
                    <span className="two-top" style={{ display: "block" }}>{d.role}</span>
                    <span className="caption">{d.sees}</span>
                  </span>
                  <ArrowRight size={16} className="faint" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

/** The Sewa mark: a gold tile with a window, as on the public site */
export function Mark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden className="mark">
      <rect width="20" height="20" rx="6" fill="var(--accent)" />
      <rect x="0.5" y="0.5" width="19" height="19" rx="5.5" fill="none" stroke="rgba(57,62,70,0.12)" />
      <rect x="6" y="6" width="8" height="8" rx="2" fill="var(--surface)" />
    </svg>
  );
}
