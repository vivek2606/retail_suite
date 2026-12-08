# Retail Suite

Billing, inventory, sales analysis, accounting and payroll for multi-branch
retailers - one platform serving many client businesses, each with the
modules it pays for, its own branding and its own users.

## How it is organised

- **Clients (tenants).** Every client's data carries its `tenantId`. The app
  only reaches it through `tenantDb(id)` / `tenantTx(id, fn)`
  (`src/lib/db.ts`), and PostgreSQL **row-level security** refuses rows of
  any other client (`prisma/migrations/*_rls`). Connect as a database role
  **without** superuser or BYPASSRLS, or the protection is off.
- **Modules** (`src/lib/modules.ts`): Core is always on; POS, Inventory,
  Sales analysis, Accounting, Payroll and add-ons are switched on per client
  in the control panel. Switching one on adds what it needs; switching one off
  is refused while another module depends on it, and keeps its data.
- **Permissions** (`src/lib/permissions.ts`) belong to modules; a role's
  permissions count only for the client's modules. Every client starts with
  Owner, Branch manager, Cashier, Storekeeper and Accountant roles.
- **Customising without code:** settings (VAT, receipt footer, discount
  limit...), roles, branches, custom fields on items / customers / sales /
  employees / suppliers, and white-label name, logo and colour.

## POS billing (offline tills)

- A **till** is any device with Chrome: desktop PC, laptop, Android tablet or
  phone, iPhone. Barcode scanners that type the code (USB or Bluetooth) work
  with no set-up; on Android Chrome the camera can scan too.
- **Works without internet.** The till page and its code are kept on the
  device by a service worker (`public/sw.js`, scope `/till/`); prices, stock,
  serials and unsent sales are kept in IndexedDB
  (`src/app/till/[tillId]/till-store.ts`). Sales are sent to
  `POST /api/pos/sync` when the connection is back; each sale has its own id,
  so sending it twice is harmless.
- **Receipt numbers never clash.** Each till runs on one device and reserves
  blocks of 200 numbers while online (`IKJ1-000123`).
- **A sale made offline is never refused** by the server - money changed
  hands. Problems (stock below zero, a serial sold twice, a discount nobody
  approved) are flagged on the sale: *Sales & receipts → Needs checking*.
- Split payments (cash / card / transfer), change; discounts up to the limit
  in Settings, more with a manager's 6-digit PIN (checked on the device, so
  also offline); returns by serial or receipt number (need a connection to
  find the sale); warranty starts on the day of sale; X report and day-end
  close with cash count, short / over.
- Receipts: A4 (office laser printer), 80mm or 58mm thermal, chosen per till.

## Inventory

Items with custom fields; serial number / IMEI on every unit of serialised
items; purchase orders → goods received (each unit scanned in) → weighted
average cost; transfers between branches (stock is "in transit" until the
other branch receives it); stock counts (phones work well) that write off
missing serials; adjustments; serial & warranty lookup showing each unit's
full history. All stock changes go through `src/lib/inventory/stock.ts`.

## Two apps in one

| Who | Signs in at | Sees |
|---|---|---|
| You, the provider | `/platform/login` | Control panel: clients, their modules, branding, status, password resets |
| A client's staff | `/login` (workspace + email + password) | Their own business only, with the menus their modules and role allow |

## Put it online

See **DEPLOY.md** (Railway: app + database, about 15 minutes, no
programming). `npm start` (`scripts/start.ts`) gets the database ready by itself before
the app starts: it needs only the host's `DATABASE_URL` and `AUTH_SECRET`,
creates the app's own database user that can't bypass row-level security,
runs migrations, then adds the platform admin and the demo client if
missing.

## Run it locally

```bash
cp .env.example .env            # set DATABASE_URL and AUTH_SECRET
npm install
npx prisma migrate deploy       # tables + row-level security
SEED_ADMIN_PASSWORD='choose-one' npm run db:seed   # platform admin + "demo" client
npm run dev
```

Demo client: workspace `demo`, `owner@demo.test` / `password123`.

## Tests

```bash
TEST_DATABASE_URL=postgresql://USER:PASS@localhost:5432/retail_test npm test
```

The database tests prove one client can never read or write another's data,
that a new client is set up completely, and that stock, serials, receipt
numbers, offline sales, returns and the day-end close add up.

`npm run test:till` drives the real till in a browser (Playwright) against the
demo on a production server: sells, cuts the network, reloads, keeps selling
with a manager-PIN discount, reconnects and sends, returns a phone by its
serial and closes the day.

## Roadmap

1. Core platform - done
2. POS billing (offline tills) + Inventory (serial numbers) - done
3. Sales analysis - next
4. Accounting
5. Payroll & HR
