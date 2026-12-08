import "dotenv/config";
import { defineConfig } from "prisma/config";

// DATABASE_URL is needed to migrate and run, not to build: hosts often
// build without the database, so building works without it.
export default defineConfig({
  schema: "prisma/schema.prisma",
  engine: "classic",
  datasource: { url: process.env.DATABASE_URL ?? "postgresql://build-only@localhost:5432/none" },
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
});
