import bcrypt from "bcryptjs";
import { platformDb } from "../src/lib/db";
import { createTenant } from "../src/lib/provision";

// Local / first setup: the platform admin and a demo client.
// SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD set the admin's login.
async function main() {
  const email = (process.env.SEED_ADMIN_EMAIL ?? "admin@retailsuite.local").toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD ?? "change-me-now";
  await platformDb.platformAdmin.upsert({
    where: { email },
    create: { email, name: "Platform Admin", passwordHash: await bcrypt.hash(password, 10) },
    update: {},
  });
  console.log(`Platform admin: ${email}`);
  if (!(await platformDb.tenant.findUnique({ where: { slug: "demo" } }))) {
    await createTenant(
      { name: "Demo Electronics Ltd", slug: "demo", appName: "Demo Electronics", modules: ["pos", "inventory", "analytics"], ownerName: "Demo Owner", ownerEmail: "owner@demo.test", ownerPassword: "password123" },
      "seed",
    );
    console.log("Demo client: workspace demo, owner@demo.test / password123");
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
