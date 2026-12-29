import { todayNepal } from "@/shared/dates";
import { PERMISSIONS, type Permission } from "@/shared/permissions";
import { person, sessionCtx, venues } from "./auth";
import { read, sql, write } from "./db";
import { ensureToday } from "./ledger";
import { planOf } from "./plan";

/** The signed-in person, their venue and what they may do; null when the session has ended or they are not at a venue */
export async function whoami(token: string | undefined) {
  const ctx = await sessionCtx(token);
  if (!ctx) return null;
  const today = todayNepal();
  // the months of a new fiscal year are created the first time someone opens the app in it
  const ready = await read(ctx, (tx) => tx.maybe(sql`select 1 from periods where tenant_id = ${ctx.tenantId} and ${today}::date between start_date and end_date`));
  if (!ready) await write(ctx, (tx) => ensureToday(tx, ctx));
  const can = (Object.keys(PERMISSIONS) as Permission[]).filter((p) => ctx.can(p));
  const [here, mine, plan] = await Promise.all([person(token), venues(token!), read(ctx, (tx) => planOf(tx, ctx))]);
  return { user: { id: ctx.userId!, name: ctx.userName, role: ctx.role }, tenantId: ctx.tenantId, venues: mine, can, today, plan, service: !!here?.service };
}

/** Somebody who is signed in but not at a venue: they left it, or have a code to type in */
export async function visitor(token: string | undefined) {
  const p = await person(token);
  return p && { person: p, venues: await venues(token!) };
}
