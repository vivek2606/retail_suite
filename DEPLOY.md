# Putting Retail Suite online (Railway)

About 15 minutes, no programming. Railway runs the app and its database
together, gives it an https address, and redeploys by itself whenever new
work is pushed to the branch.

You need: a GitHub login that can see `vivek2606/retail_suite`, and a card
for Railway's paid plan once the free trial ends (check current prices on
railway.com/pricing).

> These steps were written without access to Railway's site, so a button
> may be named slightly differently. The settings themselves are what
> matter.

## 1. Create the project

1. Go to **railway.com**, sign up **with GitHub**.
2. **New Project → Deploy from GitHub repo →** `vivek2606/retail_suite`.
   Allow Railway to see the repository if it asks.
3. Open the new service → **Settings → Source**: set the branch to
   **`claude/core-platform`** (later, `main` once the work is merged).

## 2. Add the database

1. In the project: **+ New → Database → PostgreSQL**. Leave its name as
   **Postgres** (the variables below refer to it by that name).

## 3. Set the app's variables

Open the **app** service (not Postgres) → **Variables → Raw editor**, paste
this, and change the three values marked `CHANGE`:

```
ADMIN_DATABASE_URL=${{Postgres.DATABASE_URL}}
DATABASE_URL=postgresql://retail_app:CHANGE-long-random-password@${{Postgres.PGHOST}}:${{Postgres.PGPORT}}/${{Postgres.PGDATABASE}}
AUTH_SECRET=CHANGE-another-long-random-string
AUTH_TRUST_HOST=true
SEED_ADMIN_EMAIL=you@yourcompany.com
SEED_ADMIN_PASSWORD=CHANGE-your-control-panel-password
```

- The database password: 20+ letters and digits only (no `@ : / ? #`),
  e.g. from a password manager. You never type it anywhere else.
- `AUTH_SECRET`: any 32+ random characters (it signs logins).
- If Railway shows the Postgres variables under other names, open the
  Postgres service → Variables and use its names for host, port and
  database.

Why two database addresses: the database Railway creates logs in as an
all-powerful user, which would switch off the rule that keeps clients'
data apart. On every start the app uses that login only to create its own
ordinary user (`retail_app`), and refuses to start if its own login could
see every client's data.

## 4. Deploy and get the address

1. **Deploy** (or it starts by itself). The first start takes a minute or
   two: it creates the tables, your control-panel login and the demo
   client with three weeks of sample trading. In **Deployments → logs**
   you should see `row-level security applies`, `Demo: ready` and `Ready`.
2. App service → **Settings → Networking → Generate Domain**. You get an
   address like `retail-suite-production.up.railway.app`.

## 5. Try it

- Your control panel: `https://<address>/platform/login` with
  `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`.
- The demo client: `https://<address>/login`, workspace **demo**, e.g.
  `chidi@demo.test` / `password123` (all logins are in README.md).
- On a phone: sign in, **Open a till**, set up the device, open the till.
  Then switch on airplane mode: it keeps selling and sends the sales when
  you switch it off again.

Before showing a prospect: control panel → Demo Electronics Ltd →
**Rebuild demo** (about 25 seconds) for fresh data up to yesterday.

## Later

- **Your own domain** (e.g. `app.yourcompany.ng`): Settings → Networking →
  Custom domain, then add the record it shows at your domain registrar.
- **Backups**: turn on the Postgres service's backups before real clients
  use it.
- **Real clients' data** should not share a database with the public demo:
  make a second Railway project for production, with the same steps.
