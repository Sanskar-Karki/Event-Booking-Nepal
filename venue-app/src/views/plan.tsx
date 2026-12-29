"use client";

import { ReceiptText } from "lucide-react";
import { Contact } from "@/components/Door";
import { Dot, EmptyState, Fact, Failed, Loading, Section, type Tone } from "@/components/kit";
import { useSession } from "@/components/session";
import { DataTable } from "@/components/table";
import { useGet } from "@/lib/api";
import { formatAD, formatBS, rs } from "@/lib/format";
import type { Plan, PlanInfo } from "@/lib/types";
import { daysBetween, inDays } from "@/shared/dates";
import css from "./settings.module.css";

/** A plan in one word. The team's pages use the same ones. */
export const planState = (p: Plan): { label: string; tone: Tone } => (p.paused ? { label: "Paused", tone: "wait" } : !p.open ? { label: p.kind === "trial" ? "Trial ended" : "Paid time ended", tone: "wait" } : p.kind === "trial" ? { label: "Trial", tone: "info" } : { label: "Paid", tone: "good" });

/** Settings, Plan: until when the venue can make new entries, and what it has paid for that */
export function PlanTab() {
  const { today } = useSession();
  const { data, error, refetch } = useGet<PlanInfo>("/plan");
  if (error && !data) return <Failed error={error} retry={() => void refetch()} />;
  if (!data) return <Loading rows={4} />;
  const { kind, until, open, paused, contact, payments } = data;
  const left = until ? daysBetween(today, until) : 0;
  return (
    <div className="col gap-16">
      <Section title="Your plan">
        <div className={css.plan}>
          <Fact label="Now"><Dot {...planState(data)} /></Fact>
          <Fact label="Last day">{until ? <>{formatBS(until)}{open && <span className="muted">, {inDays(left)}</span>}<div className="caption">{formatAD(until)}</div></> : "No end"}</Fact>
        </div>
        <div className={css.planWords}>
          <p>{open ? (until ? "After the last day" : "If it ever ends,") : "For now"} everything can still be read, printed and downloaded. Only new entries {open ? "stop" : "wait"}.</p>
          {(until || paused) && <p>{open ? (kind === "trial" ? "To go on after the trial" : "To pay for more time") : "To go on"}, {contact ? <>call or write to us: <Contact text={contact} /></> : "get in touch with us"}</p>}
        </div>
      </Section>
      <Section title="What you paid us">
        {payments.length ? (
          <DataTable
            card={false}
            rows={payments}
            id={(p) => p.id}
            cols={[
              { label: "Paid on", cell: (p) => formatBS(p.paid_on), width: "28%" },
              { label: "For the time until", cell: (p) => formatBS(p.covers_until), width: "28%" },
              { label: "Note", cell: (p) => <span className="muted">{p.note}</span> },
              { label: "Amount", right: true, cell: (p) => rs(p.amount) },
            ]}
            phone={(p) => (
              <>
                <div className="two">
                  <div className="two-top">{formatBS(p.paid_on)}</div>
                  <div className="two-bottom">Until {formatBS(p.covers_until)}{p.note && <>, {p.note}</>}</div>
                </div>
                <span className="num">{rs(p.amount)}</span>
              </>
            )}
          />
        ) : (
          <EmptyState icon={ReceiptText} title="Nothing yet" hint={kind === "trial" ? "The trial costs nothing" : undefined} />
        )}
      </Section>
    </div>
  );
}
