import { PrismaClient } from "@prisma/client";

// Called by scripts/start.ts before the app starts.
//
// Row-level security keeps each client's data apart, but PostgreSQL skips
// it for superusers and roles with BYPASSRLS - which is what hosted
// databases hand you by default. So:
//   1. With an admin login (the host's own), make sure the app's login -
//      the user and password in appUrl - exists as an ordinary role that
//      may create tables.
//   2. Always: refuse to start if the app's login would bypass RLS.
export async function prepareDatabase(appUrl: string, adminUrl?: string) {
  const app = new URL(appUrl);
  const role = decodeURIComponent(app.username);
  const password = decodeURIComponent(app.password);
  const database = app.pathname.replace(/^\//, "");

  if (adminUrl && new URL(adminUrl).username !== app.username) {
    if (!/^[a-z_][a-z0-9_]{2,40}$/.test(role)) throw new Error(`Use a simple name for the app's database user (got "${role}").`);
    if (password.length < 16) throw new Error("Use a password of at least 16 characters for the app's database user.");
    const admin = new PrismaClient({ datasourceUrl: adminUrl });
    try {
      const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;
      const exists = await admin.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM pg_roles WHERE rolname = ${lit(role)}`);
      if (!exists[0].n) {
        await admin.$executeRawUnsafe(`CREATE ROLE "${role}" LOGIN PASSWORD ${lit(password)} NOSUPERUSER NOBYPASSRLS NOCREATEROLE`);
        console.log(`prepare-db: created database user ${role}`);
      } else await admin.$executeRawUnsafe(`ALTER ROLE "${role}" WITH LOGIN PASSWORD ${lit(password)} NOSUPERUSER NOBYPASSRLS`);
      await admin.$executeRawUnsafe(`GRANT CONNECT, CREATE ON DATABASE "${database}" TO "${role}"`);
      await admin.$executeRawUnsafe(`GRANT USAGE, CREATE ON SCHEMA public TO "${role}"`);
    } finally {
      await admin.$disconnect();
    }
  }

  const db = new PrismaClient({ datasourceUrl: appUrl });
  try {
    const [me] = await db.$queryRaw<{ rolsuper: boolean; rolbypassrls: boolean }[]>`SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user`;
    if (me.rolsuper || me.rolbypassrls)
      throw new Error(`The database user "${role}" can bypass row-level security, so clients' data would not be kept apart. Connect as an ordinary user (see DEPLOY.md).`);
  } finally {
    await db.$disconnect();
  }
  console.log(`prepare-db: ${role} is an ordinary database user - row-level security applies`);
}
