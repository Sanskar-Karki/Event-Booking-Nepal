import { describe, expect, it } from "vitest";
import { balances, today, venue } from "./helpers";
import { demoExists, loadDemo, paisa, replay, type DemoTenant } from "../scripts/lib/demo";
import { owner } from "./helpers";
import { read } from "@/server/core/db";
import * as books from "@/server/modules/accounts/lists";

// The approved prototype works its balances out a different way (from the records, in the browser). Feeding the same
// records through this system must give the same closing balance on every account.
describe.skipIf(!demoExists())("same records, same books as the approved prototype", async () => {
  const demo = demoExists() ? await loadDemo() : null!;
  for (const name of ["Royal Banquet & Party Palace", "Shree Laxmi Party Venue"])
    it(name, async () => {
      const t = demo.TENANTS.find((x) => x.name === name) as DemoTenant;
      const data = demo.seed(new Date(`${today}T12:00:00`));
      const v = await venue({ vat: t.vatRegistered, policy: t.purchasePolicy });
      await owner.query("update tenants set books_open_date = $1 where id = $2", [t.booksOpenedAt, v.id]);
      const named = (n: string) => v.acc(n === "Bank – NIC Asia" ? "Bank Account" : n);
      const r = await replay(demo, data, t, today, { accountId: named, ctxFor: (_n, clock) => ({ ...v.ctx, clock }) });
      const steps = await r.run();

      const mine = <T extends { tenantId: string }>(x: T[]) => x.filter((y) => y.tenantId === t.id);
      const journal = demo.buildJournal({ bookings: mine(data.bookings), payments: mine(data.payments), purchases: mine(data.purchases), settlements: mine(data.settlements), expenses: mine(data.expenses), transfers: mine(data.transfers), adjustments: mine(data.adjustments), accounts: mine(data.accounts) }, t).filter((e) => e.date <= today);
      const want: Record<string, number> = {};
      for (const e of journal) for (const l of e.lines) want[l.account === "Bank – NIC Asia" ? "Bank Account" : l.account] = (want[l.account === "Bank – NIC Asia" ? "Bank Account" : l.account] ?? 0) + paisa(l.debit) - paisa(l.credit);
      const got = await balances(v);
      const diff = Object.fromEntries([...new Set([...Object.keys(want), ...Object.keys(got)])].map((k) => [k, (got[k] ?? 0) - (want[k] ?? 0)]).filter(([, d]) => d !== 0));
      console.log(`${name}: ${steps} steps, ${journal.length} prototype entries, differences:`, diff);

      // The only allowed difference: the prototype rounds each part of the income to whole rupees, this system to the paisa.
      const parts = ["Hall Rental Income", "Catering Income", "Service Income"];
      for (const [k, d] of Object.entries(diff)) {
        expect(parts, `${k} differs by ${d}`).toContain(k);
        expect(Math.abs(d as number)).toBeLessThan(100 * mine(data.bookings).length);
      }
      expect(Object.values(diff).reduce((a: number, d) => a + (d as number), 0)).toBe(0);
      expect((await read(v.ctx, (tx) => books.health(tx, v.ctx))).checks.filter((c) => !c.ok)).toEqual([]);
    });
});
