import { defineConfig } from "vitest/config";
import path from "node:path";

// Unit tests need nothing; database tests (tests/db) run against
// TEST_DATABASE_URL (a role without superuser / BYPASSRLS, so row-level
// security applies) and are skipped when it isn't set.
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/global-setup.ts"],
    setupFiles: ["tests/setup.ts"],
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 60000,
  },
});
