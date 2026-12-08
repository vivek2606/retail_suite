import "dotenv/config"; // a local .env; on a host the variables are already set
import bcrypt from "bcryptjs";
import { platformDb } from "../src/lib/db";
import { buildDemo } from "../src/lib/demo";

// Local / first setup: the platform admin and the demo client (with three
// weeks of sample trading). SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD set the
// admin's login. `npm run db:demo` rebuilds the demo client from scratch.
async function main() {
  const email = (process.env.SEED_ADMIN_EMAIL ?? "admin@retailsuite.local").toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD ?? "change-me-now";
  await platformDb.platformAdmin.upsert({
    where: { email },
    create: { email, name: "Platform Admin", passwordHash: await bcrypt.hash(password, 10) },
    update: {},
  });
  console.log(`Platform admin: ${email}`);
  const demo = await platformDb.tenant.findUnique({ where: { slug: "demo" } });
  if (!demo || process.argv.includes("--demo")) await buildDemo();
  else console.log("Demo client already there (npm run db:demo rebuilds it).");
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
