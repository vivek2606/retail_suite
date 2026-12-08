import { expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { tenantDb } from "@/lib/db";
import { createTenant } from "@/lib/provision";
import { describeDb, makeTenant } from "./helpers";

describeDb("setting up a new client", () => {
  it("adds the modules each one needs, starter roles, head office and the owner", async () => {
    const t = await makeTenant(["analytics"]); // needs POS, which needs inventory
    const db = tenantDb(t.id);
    const modules = (await db.tenantModule.findMany()).map((m) => m.module).sort();
    expect(modules).toEqual(["analytics", "core", "inventory", "pos"]);
    expect((await db.role.findMany()).map((r) => r.name).sort()).toEqual(["Accountant", "Branch manager", "Cashier", "Owner", "Storekeeper"]);
    expect((await db.branch.findMany()).map((b) => b.code)).toEqual(["HQ"]);
    const owner = await db.user.findFirstOrThrow({ include: { role: true } });
    expect(owner.role.isOwner).toBe(true);
    expect(await bcrypt.compare("password123", owner.passwordHash)).toBe(true);
    expect(await db.auditLog.count()).toBe(1);
  });

  it("refuses a workspace name already taken", async () => {
    const t = await makeTenant();
    await expect(
      createTenant({ name: "Copy", slug: t.slug, ownerName: "X Y", ownerEmail: "x@y.test", ownerPassword: "password123" }, "test"),
    ).rejects.toThrow(/taken/);
  });
});
