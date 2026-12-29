import { formatBS } from "@/shared/dates";
import { sql, type Ctx, type Tx } from "./db";

/** How long a venue can make new entries. After that everything can still be read, printed and downloaded. */
export interface Plan {
  kind: "trial" | "paid";
  /** The last day, or null when there is no end */
  until: string | null;
  /** Stopped by the team that runs the service */
  paused: boolean;
  open: boolean;
}

export async function planOf(tx: Tx, ctx: Ctx): Promise<Plan> {
  const t = await tx.one<{ plan: Plan["kind"]; plan_until: string | null; paused: boolean; open: boolean }>(sql`select plan, plan_until, paused_at is not null as paused, app.tenant_open(id) as open from tenants where id = ${ctx.tenantId}`);
  return { kind: t.plan, until: t.plan_until, paused: t.paused, open: t.open };
}

/** Whom to call about it, in the words of the company that runs the service: "01-5550123, Sunday to Friday" */
export const serviceContact = () => process.env.SERVICE_CONTACT?.trim() ?? "";

/** Why nothing new can be saved */
export const whyClosed = (p: Plan) => (p.paused ? "This venue is paused" : `${p.kind === "trial" ? "The trial" : "The paid time"} ended on ${formatBS(p.until!)}`);
