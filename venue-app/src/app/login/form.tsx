"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/ui/button";
import { ArrowRight } from "lucide-react";
import { api } from "@/lib/api";
import { Contact, Door } from "@/components/Door";
import { InitialsAvatar, Note } from "@/components/kit";
import { TextInput, useRefused } from "@/components/fields";

export type Sample = { name: string; role: string; sees: string; phone: string };

/** `contact`: whom an owner calls who forgot the password; empty when nobody was named */
export function LoginForm({ demo, signUp, contact }: { demo: Sample[]; signUp: boolean; contact: string }) {
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [asked, setAsked] = useState(0);
  const form = useRefused(null, asked);
  const [noLogin, noPassword] = [login.trim().length < 3, !password];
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
      form.current?.querySelector<HTMLInputElement>("#password")?.select(); // most often it is the password
    }
  }
  return (
    <Door>
      <div className="card login-card">
        <h1 className="h3 mb-16">Sign in</h1>
        <form
          ref={form}
          noValidate
          className="col gap-16"
          onSubmit={(e) => {
            e.preventDefault();
            if (noLogin || noPassword) setAsked(asked + 1);
            else void go(login, password);
          }}
        >
          <TextInput id="login" label="Phone or email" value={login} onChange={setLogin} autoComplete="username" autoFocus error={asked && noLogin ? "Enter your phone or email" : undefined} />
          <TextInput id="password" label="Password" type="password" value={password} onChange={setPassword} autoComplete="current-password" error={asked && noPassword ? "Enter your password" : undefined} />
          {error && <Note bad>{error}</Note>}
          <Button type="submit" variant="primary" size="lg" disabled={!!busy}>
            {busy && busy === login ? "Signing in…" : "Sign in"}
          </Button>
          <p className="caption center">
            Forgot your password? The owner of your venue can give you a new one.
            {contact && <> If you are the owner, ask us: <Contact text={contact} /></>}
          </p>
        </form>
      </div>
      {signUp && (
        <p className="login-foot">
          New here? <Link href="/signup" className="link-btn">Open an account for your venue</Link>
        </p>
      )}
      {!!demo.length && (
        <div className="demo-list">
          <p className="text-sm muted mb-8">Sample venue. Look around as:</p>
          <div className="card card-clip">
            {demo.map((d) => (
              <button key={d.phone} type="button" className="list-row" disabled={!!busy} style={{ opacity: busy && busy !== d.phone ? 0.5 : 1 }} onClick={() => void go(d.phone, "mandap-demo")}>
                <InitialsAvatar name={d.name} size={30} />
                <span className="two">
                  <span className="two-top block">{d.role}</span>
                  <span className="caption">{d.sees}</span>
                </span>
                <ArrowRight size={16} className="faint" />
              </button>
            ))}
          </div>
        </div>
      )}
    </Door>
  );
}
