import { expect, it } from "vitest";
import { tenantDb, tenantTx, platformDb, unscopedDbForTests } from "@/lib/db";
import { describeDb, makeTenant } from "./helpers";

describeDb("one client never sees another's data", () => {
  it("scopes reads, stamps writes, and the database refuses the rest", async () => {
    const a = await makeTenant();
    const b = await makeTenant();
    const dbA = tenantDb(a.id);
    const dbB = tenantDb(b.id);
    await dbA.branch.create({ data: { code: "IKJ", name: "Ikeja", tenantId: "ignored" } });
    await dbB.branch.create({ data: { code: "LEK", name: "Lekki", tenantId: "ignored" } });

    // Each sees only its own branches (HQ + its own), even unfiltered.
    expect((await dbA.branch.findMany({ orderBy: { code: "asc" } })).map((x) => x.code)).toEqual(["HQ", "IKJ"]);
    expect((await dbB.branch.findMany({ orderBy: { code: "asc" } })).map((x) => x.code)).toEqual(["HQ", "LEK"]);
    // Asking for the other client's row by id finds nothing.
    const lekki = await dbB.branch.findFirstOrThrow({ where: { code: "LEK" } });
    expect(await dbA.branch.findUnique({ where: { id: lekki.id } })).toBeNull();
    // Updating it changes nothing.
    expect((await dbA.branch.updateMany({ where: { id: lekki.id }, data: { name: "Hacked" } })).count).toBe(0);
    // Another client's tenant record is invisible too.
    expect(await dbA.tenant.findUnique({ where: { id: b.id } })).toBeNull();

    // The database itself: inserting a row for another client is refused...
    await expect(
      tenantTx(a.id, (tx) => tx.branch.create({ data: { tenantId: b.id, code: "X1", name: "Sneaky" } })),
    ).rejects.toThrow();
    // ...and with no client context nothing is visible at all.
    expect(await unscopedDbForTests.branch.count()).toBe(0);
    expect(await unscopedDbForTests.user.count()).toBe(0);

    // The control panel sees every client.
    expect(await platformDb.branch.count({ where: { tenantId: { in: [a.id, b.id] } } })).toBe(4);
  });
});
