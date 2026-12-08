import "dotenv/config"; // a local .env; on a host the variables are already set
import { PrismaClient } from "@prisma/client";

// Runs before the server starts (npm run start:prod).
//
// Row-level security keeps each client's data apart, but PostgreSQL skips
// it for superusers and roles with BYPASSRLS - which is what hosted
// databases hand you by default. So:
//   1. With ADMIN_DATABASE_URL (the host's own login), make sure the app's
//      login - the user and password in DATABASE_URL - exists as an
//      ordinary role and may create tables.
//   2. Always: refuse to start if DATABASE_URL's role would bypass RLS.

async function main() {
  const appUrl = process.env.DATABASE_URL;
  if (!appUrl) throw new Error("DATABASE_URL is not set.");
  const app = new URL(appUrl);
  const role = decodeURIComponent(app.username);
  const password = decodeURIComponent(app.password);
  const database = app.pathname.replace(/^\//, "");

  const adminUrl = process.env.ADMIN_DATABASE_URL;
  if (adminUrl && new URL(adminUrl).username !== app.username) {
    if (!/^[a-z_][a-z0-9_]{2,40}$/.test(role)) throw new Error(`Use a simple name for the app's database user (got "${role}").`);
    if (password.length < 16) throw new Error("Use a password of at least 16 characters for the app's database user.");
    const admin = new PrismaClient({ datasourceUrl: adminUrl });
    const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;
    const exists = await admin.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM pg_roles WHERE rolname = ${lit(role)}`);
    if (!exists[0].n) {
      await admin.$executeRawUnsafe(`CREATE ROLE "${role}" LOGIN PASSWORD ${lit(password)} NOSUPERUSER NOBYPASSRLS NOCREATEROLE`);
      console.log(`prepare-db: created database user ${role}`);
    } else await admin.$executeRawUnsafe(`ALTER ROLE "${role}" WITH LOGIN PASSWORD ${lit(password)} NOSUPERUSER NOBYPASSRLS`);
    await admin.$executeRawUnsafe(`GRANT CONNECT, CREATE ON DATABASE "${database}" TO "${role}"`);
    await admin.$executeRawUnsafe(`GRANT USAGE, CREATE ON SCHEMA public TO "${role}"`);
    await admin.$disconnect();
  }

  const db = new PrismaClient({ datasourceUrl: appUrl });
  const [me] = await db.$queryRaw<{ rolsuper: boolean; rolbypassrls: boolean }[]>`SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user`;
  await db.$disconnect();
  if (me.rolsuper || me.rolbypassrls)
    throw new Error(`The database user "${role}" can bypass row-level security, so clients' data would not be kept apart. Connect as an ordinary user (see DEPLOY.md).`);
  console.log(`prepare-db: ${role} is an ordinary database user - row-level security applies`);
}

main().catch((e) => {
  console.error("prepare-db:", e instanceof Error ? e.message : e);
  process.exit(1);
});
