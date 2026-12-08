import "dotenv/config"; // a local .env; on a host the variables are already set
import { spawn, spawnSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { prepareDatabase } from "./prepare-db";

// `npm start`: get the database ready, then run the app.
//
// Needs only:  DATABASE_URL (the host's database address - e.g. on Railway
// ${{Postgres.DATABASE_URL}}), AUTH_SECRET, and for the first start
// SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD.
//
// Hosted databases log you in as a user that bypasses row-level security.
// When DATABASE_URL is such a login, it is used only to create the app's
// own ordinary user (retail_app, password derived from AUTH_SECRET), and
// the app runs as that user. ADMIN_DATABASE_URL + DATABASE_URL (the older
// set-up) still work.

const log = (s: string) => console.log(`start: ${s}`);
const fail = (s: string): never => {
  console.error(`start: ${s}`);
  process.exit(1);
};

// What the host passed in - names only, never values.
const names = ["DATABASE_URL", "ADMIN_DATABASE_URL", "AUTH_SECRET", "AUTH_TRUST_HOST", "SEED_ADMIN_EMAIL", "SEED_ADMIN_PASSWORD", "PORT", "PGHOST", "PGUSER", "PGDATABASE"];
log(`settings received: ${names.map((n) => `${n}=${process.env[n] ? "yes" : "no"}`).join(", ")}`);
const other = Object.keys(process.env).filter((k) => /DATABASE|POSTGRES|^PG/.test(k) && !names.includes(k));
if (other.length) log(`other database settings seen: ${other.join(", ")}`);

async function main() {
  let appUrl = process.env.DATABASE_URL || "";
  let adminUrl = process.env.ADMIN_DATABASE_URL || "";
  const { PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE } = process.env;
  if (!appUrl && !adminUrl && PGHOST && PGUSER && PGDATABASE)
    adminUrl = `postgresql://${encodeURIComponent(PGUSER)}:${encodeURIComponent(PGPASSWORD ?? "")}@${PGHOST}:${PGPORT || 5432}/${PGDATABASE}`;
  if (!appUrl && !adminUrl)
    fail("no database address. On Railway: app service → Variables → add DATABASE_URL = ${{Postgres.DATABASE_URL}} (use your database service's exact name), then apply the change and redeploy.");
  if (!process.env.AUTH_SECRET) fail("AUTH_SECRET is not set (any 32+ random characters). Add it in the app service's Variables.");

  // One address that turns out to be the host's all-powerful login: use it to set up the app's own user.
  if (appUrl && !adminUrl) {
    const { PrismaClient } = await import("@prisma/client");
    const db = new PrismaClient({ datasourceUrl: appUrl });
    try {
      const [me] = await db.$queryRaw<{ rolsuper: boolean; rolbypassrls: boolean }[]>`SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user`;
      if (me.rolsuper || me.rolbypassrls) {
        adminUrl = appUrl;
        appUrl = "";
      }
    } catch (e) {
      fail(`can't reach the database: ${e instanceof Error ? e.message.split("\n").filter(Boolean).pop() : e}`);
    } finally {
      await db.$disconnect();
    }
  }
  if (!appUrl) {
    const u = new URL(adminUrl);
    u.username = "retail_app";
    u.password = createHmac("sha256", process.env.AUTH_SECRET!).update("retail_app database user").digest("hex").slice(0, 40);
    appUrl = u.toString();
    log("the app will use its own database user retail_app");
  }

  await prepareDatabase(appUrl, adminUrl || undefined);
  const env = { ...process.env, DATABASE_URL: appUrl };
  for (const [cmd, args] of [
    ["node_modules/.bin/prisma", ["migrate", "deploy"]],
    ["node_modules/.bin/tsx", ["prisma/seed.ts"]],
  ] as const) {
    const r = spawnSync(cmd, args, { stdio: "inherit", env });
    if (r.status !== 0) fail(`${cmd.split("/").pop()} ${args.join(" ")} failed (exit ${r.status ?? r.signal}).`);
  }

  log(`starting the app on port ${process.env.PORT || 3000}`);
  const app = spawn("node_modules/.bin/next", ["start"], { stdio: "inherit", env });
  for (const sig of ["SIGTERM", "SIGINT"] as const) process.on(sig, () => app.kill(sig));
  app.on("exit", (code, signal) => {
    log(`the app stopped (${signal ?? `exit ${code}`})`);
    process.exit(code ?? 1);
  });
}

main().catch((e) => fail(e instanceof Error ? e.message : String(e)));
