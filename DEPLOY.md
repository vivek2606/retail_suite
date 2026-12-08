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
this, change the values marked `CHANGE`, save, and **apply / deploy** the
change (Railway holds variable changes until you do):

```
DATABASE_URL=${{Postgres.DATABASE_URL}}
AUTH_SECRET=CHANGE-32-or-more-random-letters-and-digits
AUTH_TRUST_HOST=true
SEED_ADMIN_EMAIL=you@yourcompany.com
SEED_ADMIN_PASSWORD=CHANGE-your-control-panel-password
```

- `Postgres` is the name of the database service. If yours is called
  something else (look at its box in the project), use that exact name.
- `AUTH_SECRET` signs logins and also sets the app's own database password,
  so don't change it later.

Why: the database Railway creates logs in as an all-powerful user, which
would switch off the rule that keeps clients' data apart. On every start
the app uses that login only to create its own ordinary user
(`retail_app`), and refuses to start if its own login could see every
client's data.

The first line of every start's log lists which of these settings the app
received (names only, never values), e.g.
`start: settings received: DATABASE_URL=yes, AUTH_SECRET=yes, ...`. A `no`
there means the variable isn't reaching the app service.

## 4. Deploy and get the address

1. **Deploy** (or it starts by itself). The first start takes a minute or
   two: it creates the tables, your control-panel login and the demo
   client with three weeks of sample trading. In **Deployments → logs**
   you should see `row-level security applies`, `Demo: ready`,
   `starting the app on port …` and `Ready`.
2. App service → **Settings → Networking → Generate Domain**. You get an
   address like `retail-suite-production.up.railway.app`. If it asks for a
   port, give the one in the log line `starting the app on port …`
   (Railway usually picks it for you).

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
