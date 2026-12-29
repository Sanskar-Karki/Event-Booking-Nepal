# Sewa for Business: the venue app

The app that party palaces and banquet venues sign in to. It is one service for many venues: an owner opens an account alone, tries everything for a while, and works in books that no other venue can reach. It keeps two things in one place:

- **Bookings**: a calendar with a morning and an evening for every hall, dates on hold, wedding dates, menus and prices, and the booking itself from the first call to the day of the event.
- **Accounts**: customer advances, event income, supplier bills, expenses, cash and wallets, VAT and TDS, month close, and reports.

One login can work at several venues. Five roles, Nepali (BS) dates, phone and desktop, light and dark. Real backend: PostgreSQL, a server API, and a ledger that cannot be edited, only reversed.

## Run it

Needs Node 22 or newer. No Docker and no database to install: a private PostgreSQL is kept in `.data/`.

```bash
npm install
npm run build
npm start          # http://localhost:3400
```

The first start creates `.env.local`, the database, two sample venues full of bookings and four that have just started. The samples come from `scripts/sample/`, a copy of the prototype's data; for a venue with empty books, use "Open an account for your venue" on the sign-in page. `npm run dev` is for changing code; judge speed on `npm start`.

With the sample logins on, only this computer can open the app. To try it on a phone on your own Wi-Fi: `HOST=0.0.0.0 npm start`, then open the "Network" address it prints.

Sample logins use the password `mandap-demo`, or one click on the sign-in page:

| Phone | Role | Sees |
|---|---|---|
| 9851000001 | Owner, both venues | Everything |
| 9851000004 | Accountant, both venues | Bookings, the books, reports and closing |
| 9851000002 | Manager | Bookings, customer payments and reports |
| 9851000003 | Front desk | Bookings and customer payments |
| 9851000005 | Kitchen | What to cook, for how many and where, without prices |
| 9856000006, 9856000007 | Manager and Front desk of the Pokhara venue | The same, for their own venue |
| 9800000011 | Owner of a new venue on trial | An empty venue in its first days |
| 9800000012, 9800000013, 9800000014 | Owners whose trial ends in 5 days, has ended, and whose venue is paused | What the app says then |
| 9800000001 | The team that runs the service | Every venue and its plan, nobody's books |

A database made before these were added shows only the ones it has. `npm run db:reset` enters all of them.

| Command | What it does |
|---|---|
| `npm run venue` | Opens a real venue with empty books and an owner login, paid for without an end |
| `npm run team` | Puts somebody on the team that runs the service, or with `-- --phone X --remove` takes them off it |
| `npm run db:migrate` | Brings the tables of an existing database up to date. `npm run dev` and `npm start` do this for the local one |
| `npm run db:reset` | Deletes everything in the local database and enters the samples again |
| `npm test` | 128 tests, most of them against a real database |
| `npm run typecheck`, `npm run lint` | Code checks |

## The rules it keeps

Bookings:

- **A hall cannot be given twice.** One hall, one half of a day, one booking: PostgreSQL refuses the second one, even when two people save at the same moment. A whole day takes both halves.
- **A hold ends by itself.** After its last day the date is free again. Nobody has to remember it, and the family's details stay.
- **A price stays as it was agreed.** A new price list is only used for new bookings. Lowering an agreed price needs the owner, a manager or the accountant.
- **Wedding dates are the venue's own.** They are marked by hand from the patro the venue follows; the app never claims to know them.

Money:

- **Money is whole paisa.** No decimals are ever added up.
- **Every transaction balances.** PostgreSQL itself refuses one that does not.
- **Nothing is edited or deleted.** A mistake is reversed by a linked entry, and both stay visible.
- **An advance is not income.** It is money held for the customer until the event is marked completed. Then the whole bill becomes income, once.
- **Balances are added up from the ledger**, never stored beside it. What a customer owes and what a bill still needs cannot drift from the books.
- **A closed month cannot change.** Only an owner can reopen it, with a reason.
- **Voucher numbers have no gaps**, and start again each fiscal year.
- **Pressing Save twice posts once.**

The service:

- **One venue cannot see another.** PostgreSQL checks this on every row, not only the app. A test fails when a new table is added without that check.
- **Nobody is locked out of their own books.** After the trial or the paid time, everything can still be read, printed and downloaded. Only new entries stop. Taking somebody's access away still works.
- **The team sees the plan, not the books.** It sees which venues there are, who works there, how many bookings and transactions each has, and until when they paid. No customer and no amount. What it changes is written down, and the owner reads it in Activity.
- **A phone number alone lets nobody in.** Somebody who has a login joins another venue with a code of 8 digits from its owner. It works once, for that person, for 7 days.
- **Two venues in two tabs never mix.** When the other tab opened another venue, the first one says so and saves nothing.

`Settings → Books check` adds up every transaction again and shows the result.

## The pages

| Page | What it is for |
|---|---|
| Home | The next 7 days, one to-do list, and what is coming up. For the kitchen: what to cook |
| Calendar | The month as the register at the palace: halls down the side, morning and evening of each day. On a phone, a month of marks and one day in words |
| Bookings | Coming up, On hold, To complete, Still owe, All. A booking's page has its price, payments, papers and history |
| Money | To collect, Received, and Cash check by staff |
| Suppliers | To pay, All bills, Suppliers. Each supplier has a statement |
| Accounts | Overview, Ledger, Profit per event, VAT and exports |
| Reports | The questions an owner asks. Transactions, Account list, Close month and Activity are there too, under "For your accountant" |
| Settings | Venue, Halls and prices, Staff, Tax rates, Connections, Books check, Plan |

Outside a venue:

| Page | What it is for |
|---|---|
| `/login`, `/signup` | Signing in, and opening an account with a first venue |
| `/start` | Somebody who is at no venue: join with a code, or open one |
| `/platform` | The team: every venue, its plan and payments, pausing, a new password for an owner. For everybody else this page does not exist |

There is no "record" menu: each action is a button on the page it belongs to, and search (Ctrl K or ⌘K) finds them all. Forms show the needed fields; the rest open with "More details".

**On paper**: receipts, statements and the booking slip have their own print pages (`src/app/print/`). The calendar, the kitchen's list, reports, transactions and the VAT registers print from the page itself, in ink on white (`src/ui/print.css`). Money papers say "Not a tax invoice". The VAT bill itself comes from the venue's approved bill book or billing software.

## Where things are

| Path | What |
|---|---|
| `db/migrations/` | Tables, ledger rules, access rules. One database for every module, applied in order. A migration that has run anywhere is never changed: add the next number |
| `src/server/core/` | Always on, never sold alone: logins and roles, signing up, plans, the team, events, the ledger, voucher numbers, advances, completion, refunds, reversal, audit log |
| `src/server/modules/booking/` | Bookings: the calendar, holds, halls, menus, services and booking rules |
| `src/server/modules/accounts/` | Accounts: supplier bills, expenses, transfers, cash counts, month close, reports, the books check |
| `src/server/routes.ts`, `src/server/service-routes.ts` | Every API route of a venue with the permission it needs, and those of the team |
| `src/shared/` | Money, BS dates, roles, input checks: used by server and screens |
| `src/ui/` | The look: colour tokens (light and dark), base styles, buttons, dialogs, the side panel, menus, the search list, print |
| `src/components/`, `src/views/` | Screens. Every form is in `components/record/`; each screen keeps its own layout in a `.module.css` next to it. `components/nav.ts` lists every page and action once |
| `scripts/` | Setup, sample data (`scripts/sample/`), new venue |
| `tests/` | `oracle.test.ts` compares the ledger with the prototype's own totals; `demo-flow.test.ts` walks the demo's desk steps; `booking.test.ts` covers halls, holds and double booking; `service.test.ts` covers sign-up, plans, codes and the team; `database.test.ts` attacks the database directly |

Core never imports from a module. A new module gets its own folder in `src/server/modules/` and posts money through core, so a venue that adds Accounts later finds its books already there.

**Bookings** (migration `006_booking.sql`):

| Step | Route |
|---|---|
| Who has which hall, for a range of days | `GET /api/v1/calendar?from=&to=` |
| Mark a wedding date or write a note on a day | `PUT /api/v1/calendar/day` |
| New booking, or a date on hold (`"status": "tentative"` with `holdUntil`) | `POST /api/v1/events` |
| Confirm a hold, hold it longer, let it go | `POST /api/v1/events/:id/confirm`, `/hold`, `/release` |
| Families who booked here before, by name or phone | `GET /api/v1/customers?q=` |
| Halls with their three prices; menus and services; the extra on wedding dates, the advance and the length of a hold | `/api/v1/halls`, `/api/v1/price-list`, `/api/v1/booking-rules` |

**Desk steps** (migration `005_desk_flow.sql`):

| Step | Route |
|---|---|
| Cancel, refund part and keep the rest as a fee, in one step | `POST /api/v1/events/:id/cancel-settle` |
| VAT bill no. from the venue's own bill book, on a payment or at completion | `billBookNo` on `/api/v1/events/:id/collections` and `/api/v1/events/:id/complete`; shown in the VAT sales register |
| Print count: the first print says Original, every later one "Copy of original (n)". The log cannot be changed | `POST /api/v1/entries/:id/prints` |
| Cash check by staff: who took how much, into which cash or wallet | `GET /api/v1/reports/takings?date=` |
| Profit per event: income less the bills and expenses tagged to it | `GET /api/v1/reports/event-profit?from=&to=` |

**The service** (migration `007_service.sql`):

| Step | Route |
|---|---|
| Open an account with a first venue | `POST /api/v1/session/sign-up` |
| Another venue for the same login, or join one with a code | `POST /api/v1/session/open-venue`, `/session/join` |
| Add staff. A new phone gets a login; a known one gives back `invited: true` and a code to read out | `POST /api/v1/staff`, then `/api/v1/invitations` |
| The venue's own plan and what it paid | `GET /api/v1/plan` |
| Move the first day of the books, while nothing is posted | `PUT /api/v1/books-open` |
| The team: venues, plan, payments, pause, new password | `/api/v1/service/venues`, `/api/v1/service/venues/:id/plan`, `/payments`, `/pause`, `/password` |

A venue without time left gets `403 READ_ONLY` on everything that would save.

**The look** is cream with the blue opposite it on the colour wheel for the main action, red only for money that is late, set in Instrument Sans. A booked hall is a blue tint, a hold is dashed, and marigold means a wedding date. Every colour is a variable in `src/ui/tokens.css`; nothing else writes a colour. Fonts are stored in `src/app/fonts/`, so no page waits on another server.

**Browsers:** Safari 17 (iPhone iOS 17), Chrome 114, Edge 114 and Firefox 125, or newer. Menus and messages use the browser's own pop-up layer; older browsers still open the app, but menus show as plain boxes.

## Connect another system

`Settings → Connections` makes a key, for example for your website or an older booking system. The other system sends bookings and payments with it. It cannot read the books or change settings. Amounts are in paisa.

```bash
curl -X POST http://localhost:3400/api/v1/events/sync \
  -H "Authorization: Bearer mk_…" -H "Content-Type: application/json" \
  -d '{"bookingRef":"WEB-101","customerName":"Sita Shrestha","eventType":"Wedding","eventDate":"2027-01-15","hall":"Grand Hall","shift":"Evening","hallAmount":10000000,"cateringAmount":35000000,"serviceAmount":0}'
```

Sending the same `bookingRef` again updates that event. A `hall` whose name is on the venue's list takes its place on the calendar; without a `shift` it takes the whole day. For payments, `POST /api/v1/events/:id/collections` with a `sourceKey`; the same key is never counted twice.

## Run the service

Three settings, all optional, read when a page is opened:

| Setting | What it does | Without it |
|---|---|---|
| `TRIAL_DAYS` | How long a new venue can try everything, 1 to 365 days. Venues already here keep theirs | 30 |
| `SERVICE_CONTACT` | Whom owners call to pay or when they forgot their password, as they should read it: `01-5550123, Sunday to Friday`. Phones and e-mail addresses in it can be pressed | The app says "get in touch with us" |
| `SIGNUP=closed` | Nobody can open an account alone. The team opens venues with "Add venue" | Anybody can |

There are no prices in the app and no payment inside it. An owner pays the way you agree, then somebody on the team opens the venue at `/platform` and presses "Record payment": that sets the last day, and the owner sees the payment under `Settings → Plan`. One owner can have three venues on trial at the same time.

Still to decide or add before many strangers sign up: terms and a privacy text to link from the sign-up page, and an SMS provider if phone numbers should be confirmed. Until then a phone number is only what the person typed.

## Host it for real use

1. Have PostgreSQL (built and tested on 18), and copy `.env.example` to `.env.local` with its two addresses.
2. `npm run db:migrate`, `npm run team` for yourself, `npm run build`, `npm start`.
3. Put it behind HTTPS. Do not set `DEMO_LOGINS` or `LOCAL_DB`. The proxy in front sets `X-Forwarded-For` to the visitor's own address (nginx: `$remote_addr`); the limit on new accounts counts by it.
4. Back up the database every day, and try a restore once. The app does not do this for you.

For a new version, take a backup, then run `npm run db:migrate` before you start it. Migration 006 puts every hall already named on a booking on the list of halls; add their sizes and prices afterwards in `Settings → Halls and prices`. Migration 007 leaves venues that are already there paid for without an end.

## Ask an accountant before real use

These depend on tax law, so they are open on purpose:

- **VAT on advances.** VAT is recorded when the event is completed. Section 6 of the VAT Act may make it due when the advance is received.
- **TDS rates.** None are filled in. Add yours in `Settings → Tax rates`.
- **VAT invoices.** This is not IRD-certified billing software. Its printed bill says so; issue the VAT invoice from your approved book or software.

There is no bank statement import. Bank and wallet accounts are places money is paid into and out of.
