# Sewa for Business: the venue app

The app that venues sign in to. Its first module is **Accounts**: customer advances, event income, supplier bills, expenses, cash and wallets, VAT and TDS, month close, and reports. Several venues, five roles, Nepali (BS) dates, phone and desktop, light and dark. Booking will be the next module, in the same app and the same database.

Real backend: PostgreSQL, a server API, and a ledger that cannot be edited, only reversed.

## Run it

Needs Node 22 or newer. No Docker and no database to install: a private PostgreSQL is kept in `.data/`.

```bash
npm install
npm run build
npm start          # http://localhost:3400
```

The first start creates `.env.local`, the database and two sample venues. The samples come from `scripts/sample/`, a copy of the prototype's data; for a real venue with empty books, run `npm run venue`. `npm run dev` is for changing code; judge speed on `npm start`.

With the sample logins on, only this computer can open the app. To try it on a phone on your own Wi-Fi: `HOST=0.0.0.0 npm start`, then open the "Network" address it prints.

Sample logins use the password `mandap-demo`, or one click on the sign-in page:

| Phone | Role |
|---|---|
| 9851000001 | Owner, both venues |
| 9851000004 | Accountant, both venues |
| 9851000002 | Manager |
| 9851000003 | Front desk |

| Command | What it does |
|---|---|
| `npm run venue` | Opens a real venue with empty books and an owner login |
| `npm run db:reset` | Deletes everything in the local database and enters the samples again |
| `npm test` | 67 tests against a real database |
| `npm run typecheck`, `npm run lint` | Code checks |

## The rules it keeps

- **Money is whole paisa.** No decimals are ever added up.
- **Every transaction balances.** PostgreSQL itself refuses one that does not.
- **Nothing is edited or deleted.** A mistake is reversed by a linked entry, and both stay visible.
- **An advance is not income.** It is money held for the customer until the event is marked completed. Then the whole bill becomes income, once.
- **Balances are added up from the ledger**, never stored beside it. What a customer owes and what a bill still needs cannot drift from the books.
- **A closed month cannot change.** Only an owner can reopen it, with a reason.
- **Voucher numbers have no gaps**, and start again each fiscal year.
- **Pressing Save twice posts once.**
- **One venue cannot see another.** PostgreSQL checks this on every row, not only the app.

`Settings → Books check` adds up every transaction again and shows the result.

## Where things are

| Path | What |
|---|---|
| `db/migrations/` | Tables, ledger rules, access rules. One database for every module. Applied in order at start |
| `src/server/core/` | Always on, never sold alone: logins and roles, the ledger, voucher numbers, event advances, completion, refunds, reversal, audit log |
| `src/server/modules/accounts/` | The Accounts module: supplier bills, expenses, transfers, cash counts, month close, reports, the books check |
| `src/server/routes.ts` | Every API route with the permission it needs |
| `src/shared/` | Money, BS dates, roles, input checks: used by server and screens |
| `src/ui/` | The look: colour tokens (light and dark), base styles, buttons, dialogs, the side panel, menus, the search list |
| `src/components/`, `src/views/` | Screens. Every form is in `components/record/`; each screen keeps its own layout in a `.module.css` next to it |
| `scripts/` | Setup, sample data (`scripts/sample/`), new venue |
| `tests/` | `oracle.test.ts` compares the ledger with the prototype's own totals; `demo-flow.test.ts` walks the Mandap demo's desk steps |

Core never imports from a module. A new module (Booking next) gets its own folder in `src/server/modules/` and posts money through core, so a venue that adds Accounts later finds its books already there.

**Kept simple, like the Mandap demo**: the menu is Home, Money, Suppliers, Accounts, Bookings, Reports, Settings. Money has Owed, Received and Cash check by staff. Accounts has Overview, Ledger, Profit per event, and VAT and exports. Transactions, Account list, Close month and Activity sit on Reports under "For your accountant". Home is one to-do list and the next events. There is no Record menu: each action is a button on the page it belongs to, and search (⌘K) finds them all. Forms show the needed fields; the rest open with "More details".

**Desk steps from the demo** (migration `005_desk_flow.sql`):

| Step | Route |
|---|---|
| Cancel, refund part and keep the rest as a fee, in one step | `POST /api/v1/events/:id/cancel-settle` |
| VAT bill no. from the venue's own bill book, on a payment or at completion | `billBookNo` on `/api/v1/events/:id/collections` and `/api/v1/events/:id/complete`; shown in the VAT sales register |
| Print count: the first print says Original, every later one "Copy of original (n)". The log cannot be changed | `POST /api/v1/entries/:id/prints` |
| Cash check by staff: who took how much, into which cash or wallet | `GET /api/v1/reports/takings?date=` |
| Profit per event: income less the bills and expenses tagged to it | `GET /api/v1/reports/event-profit?from=&to=` |

Printouts say "Not a tax invoice". The VAT bill itself comes from the venue's approved bill book or billing software.

**The look** is cream with the blue opposite it on the colour wheel for the main action, red only for money that is late, set in Instrument Sans. Every colour is a variable in `src/ui/tokens.css`; nothing else writes a colour. Fonts are stored in `src/app/fonts/`, so no page waits on another server.

**Browsers:** Safari 17 (iPhone iOS 17), Chrome 114, Edge 114 and Firefox 125, or newer. Menus and messages use the browser's own pop-up layer; older browsers still open the app, but menus show as plain boxes.

## Connect the booking system

`Settings → Connections` makes a key. The other system sends bookings and payments with it. It cannot read the books or change settings. Amounts are in paisa.

```bash
curl -X POST http://localhost:3400/api/v1/events/sync \
  -H "Authorization: Bearer mk_…" -H "Content-Type: application/json" \
  -d '{"bookingRef":"BK-101","customerName":"Sita Shrestha","eventType":"Wedding","eventDate":"2027-01-15","hallAmount":10000000,"cateringAmount":35000000,"serviceAmount":0}'
```

Sending the same `bookingRef` again updates that event. For payments, `POST /api/v1/events/:id/collections` with a `sourceKey`; the same key is never counted twice.

## Host it for real use

1. Have PostgreSQL (built and tested on 18), and copy `.env.example` to `.env.local` with its two addresses.
2. `npm run db:migrate`, `npm run venue`, `npm run build`, `npm start`.
3. Put it behind HTTPS. Do not set `DEMO_LOGINS` or `LOCAL_DB`.
4. Back up the database every day, and try a restore once. The app does not do this for you.

## Ask an accountant before real use

These depend on tax law, so they are open on purpose:

- **VAT on advances.** VAT is recorded when the event is completed. Section 6 of the VAT Act may make it due when the advance is received.
- **TDS rates.** None are filled in. Add yours in `Settings → Tax rates`.
- **VAT invoices.** This is not IRD-certified billing software. Its printed bill says so; issue the VAT invoice from your approved book or software.

There is no bank statement import. Bank and wallet accounts are places money is paid into and out of.
