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

## Two apps in one

| Who | Signs in at | Sees |
|---|---|---|
| You, the provider | `/platform/login` | Control panel: clients, their modules, branding, status, password resets |
| A client's staff | `/login` (workspace + email + password) | Their own business only, with the menus their modules and role allow |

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
and that a new client is set up completely.

## Roadmap

1. Core platform - done
2. POS billing (offline tills) + Inventory (serial numbers) - next
3. Sales analysis
4. Accounting
5. Payroll & HR
