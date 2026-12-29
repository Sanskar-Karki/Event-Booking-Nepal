import { addDays } from "@/shared/dates";
import type { PeriodStatus } from "@/shared/types";
import { sql, type Ctx, type Tx } from "@/server/core/db";
import { AppError, notFound } from "@/server/core/errors";
import { audit, todayFor } from "@/server/core/ledger";

export async function setPeriod(tx: Tx, ctx: Ctx, id: number, action: "review" | "close" | "reopen" | "open", reason: string): Promise<{ status: PeriodStatus }> {
  const p = await tx.maybe<{ label: string; status: PeriodStatus }>(sql`select label, status from periods where tenant_id = ${ctx.tenantId} and id = ${id} for update`);
  if (!p) throw notFound("This month");
  const to: PeriodStatus = action === "review" ? "review" : action === "close" ? "closed" : "open";
  if (p.status === to) return { status: to };
  if (p.status === "closed") {
    if (action !== "reopen") throw new AppError("MONTH_CLOSED", `${p.label} is closed. Only the owner can reopen it.`, 409);
    if (!ctx.can("month.reopen")) throw new AppError("FORBIDDEN", "Only the owner can reopen a closed month.", 403);
    if (reason.length < 4) throw new AppError("REASON_NEEDED", "Write why the month is being reopened.");
  }
  if (action === "close") {
    const blockers = (await checklist(tx, ctx, id)).filter((c) => c.blocking && !c.ok);
    if (blockers.length) throw new AppError("NOT_READY", blockers[0].title, 409);
  }
  await tx.run(sql`update periods set status = ${to} where tenant_id = ${ctx.tenantId} and id = ${id}`);
  await tx.run(sql`insert into period_events (tenant_id, period_id, action, reason, user_name, at) values (${ctx.tenantId}, ${id}, ${to === "closed" ? "closed" : p.status === "closed" ? "reopened" : to}, ${reason}, ${ctx.userName}, coalesce(${ctx.clock ?? null}::timestamptz, now()))`);
  await audit(tx, ctx, action === "close" ? "Closed month" : p.status === "closed" ? "Reopened month" : action === "review" ? "Sent month for review" : "Took month back from review", `${p.label}${reason ? ` – ${reason}` : ""}`, "period", id);
  return { status: to };
}

export interface Check {
  key: string;
  title: string;
  hint: string;
  ok: boolean;
  blocking: boolean;
  count: number;
  href: string;
}

/** What an accountant would look at before closing. Only real errors block; the rest is a reminder. */
export async function checklist(tx: Tx, ctx: Ctx, id: number): Promise<Check[]> {
  const p = await tx.maybe<{ start_date: string; end_date: string; label: string }>(sql`select start_date, end_date, label from periods where tenant_id = ${ctx.tenantId} and id = ${id}`);
  if (!p) throw notFound("This month");
  const t = ctx.tenantId;
  // in the month still running, an event or a bill counts once its own day has passed, as on Home
  const today = todayFor(ctx);
  const last = p.end_date < today ? p.end_date : addDays(today, -1);
  const r = await tx.one<{ diff: number; not_done: number; negative: number; bills_due: number }>(sql`
    select
      (select coalesce(sum(debit - credit), 0)::bigint from journal_lines where tenant_id = ${t} and entry_date <= ${p.end_date}) as diff,
      (select count(*) from events where tenant_id = ${t} and status in ('confirmed', 'tentative') and event_date between ${p.start_date} and ${last} and total > 0) as not_done,
      (select count(*) from (select a.id from accounts a join journal_lines l on l.tenant_id = a.tenant_id and l.account_id = a.id
        where a.tenant_id = ${t} and a.profile = 'Cash' and l.entry_date <= ${p.end_date} group by a.id having sum(l.debit - l.credit) < 0) x) as negative,
      (select count(*) from bills b where b.tenant_id = ${t} and b.voided_at is null and b.due_date <= ${last}
        and (select coalesce(sum(l.credit - l.debit), 0) from journal_lines l join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id and a.system_key = 'payable' where l.tenant_id = b.tenant_id and l.bill_id = b.id) > 0) as bills_due`);
  return [
    { key: "balanced", title: r.diff === 0 ? "The books balance" : "The books do not balance", hint: "Total debits equal total credits", ok: r.diff === 0, blocking: true, count: 0, href: "/reports/trial-balance" },
    { key: "events", title: r.not_done ? `${r.not_done} past ${r.not_done === 1 ? "event is" : "events are"} not marked completed` : "Every event is completed or cancelled", hint: "Their income will be missing from this month", ok: !r.not_done, blocking: false, count: r.not_done, href: "/events?view=waiting" },
    { key: "cash", title: r.negative ? "A cash box is below zero" : "No cash box is below zero", hint: "Usually a missing payment or a wrong “paid from” account", ok: !r.negative, blocking: false, count: r.negative, href: "/accounts" },
    { key: "bills", title: r.bills_due ? `${r.bills_due} supplier ${r.bills_due === 1 ? "bill is" : "bills are"} past due` : "No supplier bill is past due", hint: "They stay payable; this is only a reminder", ok: !r.bills_due, blocking: false, count: r.bills_due, href: "/bills" },
  ];
}

export async function listPeriods(tx: Tx, ctx: Ctx) {
  return tx.many<Record<string, unknown> & { id: number }>(sql`
    select p.id, p.key, p.label, p.fiscal_year, p.start_date, p.end_date, p.status,
      coalesce((select sum(l.credit - l.debit) from journal_lines l join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id where l.tenant_id = p.tenant_id and l.entry_date between p.start_date and p.end_date and a.category = 'Income'), 0)::bigint as income,
      coalesce((select sum(l.debit - l.credit) from journal_lines l join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id where l.tenant_id = p.tenant_id and l.entry_date between p.start_date and p.end_date and a.category = 'Expense'), 0)::bigint as expense,
      (select count(*) from journal_entries e where e.tenant_id = p.tenant_id and e.period_id = p.id) as entries,
      coalesce((select json_agg(json_build_object('action', x.action, 'reason', x.reason, 'user', x.user_name, 'at', x.at) order by x.id desc) from period_events x where x.tenant_id = p.tenant_id and x.period_id = p.id), '[]') as history
    from periods p where p.tenant_id = ${ctx.tenantId} and p.start_date <= ${todayFor(ctx)} order by p.start_date desc`);
}

