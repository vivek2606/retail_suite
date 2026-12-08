import { describe } from "vitest";
import { createTenant } from "@/lib/provision";

export const describeDb = process.env.TEST_DATABASE_URL ? describe : describe.skip;

let n = 0;
export async function makeTenant(modules: string[] = []) {
  n++;
  const slug = `t${Date.now().toString(36)}${n}`;
  return createTenant(
    { name: `Test Store ${slug}`, slug, modules, ownerName: "Owner", ownerEmail: `owner@${slug}.test`, ownerPassword: "password123" },
    "test",
  );
}
