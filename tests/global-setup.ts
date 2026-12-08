import { execSync } from "node:child_process";

// The test database gets the migrations (tables + row-level security).
export default function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return;
  if (!/test/i.test(url)) throw new Error("TEST_DATABASE_URL must point at a test database (its name containing 'test').");
  execSync("npx prisma migrate deploy", { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } });
}
