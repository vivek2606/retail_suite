import { expect, it } from "vitest";
import { tenantDb, tenantTx } from "@/lib/db";
import { adjustStock, finishTransfer, postCount, receiveGoods, recordCount, sendTransfer, startCount } from "@/lib/inventory/stock";
import { describeDb, makeTenant } from "./helpers";

// A client with two shops, a supplier, a phone (serialised) and a cable.
async function shop() {
  const t = await makeTenant(["inventory"]);
  const db = tenantDb(t.id);
  const hq = await db.branch.findFirstOrThrow();
  const ikj = await db.branch.create({ data: { tenantId: t.id, code: "IKJ", name: "Ikeja" } });
  const supplier = await db.supplier.create({ data: { tenantId: t.id, name: "Samsung West Africa" } });
  const phone = await db.item.create({ data: { tenantId: t.id, sku: "SM-A15", name: "Samsung A15", isSerialised: true, warrantyMonths: 12, sellPrice: "180000" } });
  const cable = await db.item.create({ data: { tenantId: t.id, sku: "USB-C", name: "USB-C cable", sellPrice: "3500" } });
  const a = { tenantId: t.id, userName: "Tester" };
  const tx = <T,>(fn: Parameters<typeof tenantTx<T>>[1]) => tenantTx(t.id, fn);
  const level = async (itemId: string, branchId: string) => (await db.stockLevel.findUnique({ where: { itemId_branchId: { itemId, branchId } } }))?.qty ?? 0;
  return { t, db, hq, ikj, supplier, phone, cable, a, tx, level };
}

describeDb("inventory", () => {
  it("receives goods with serial numbers and keeps a weighted average cost", async () => {
    const s = await shop();
    const r1 = await s.tx((tx) => receiveGoods(tx, s.a, { supplierId: s.supplier.id, branchId: s.hq.id, lines: [{ itemId: s.phone.id, qty: 2, unitCost: 15000000, serials: ["imei1", "IMEI2"] }, { itemId: s.cable.id, qty: 10, unitCost: 100000, serials: [] }] }));
    expect(r1.number).toBe("GRN-00001");
    await s.tx((tx) => receiveGoods(tx, s.a, { supplierId: s.supplier.id, branchId: s.ikj.id, lines: [{ itemId: s.phone.id, qty: 1, unitCost: 16500000, serials: ["IMEI3"] }] }));
    expect(await s.level(s.phone.id, s.hq.id)).toBe(2);
    expect(await s.level(s.phone.id, s.ikj.id)).toBe(1);
    // (2 x 150,000 + 1 x 165,000) / 3 = 155,000
    expect(Number((await s.db.item.findUniqueOrThrow({ where: { id: s.phone.id } })).avgCost)).toBe(155000);
    const units = await s.db.serialUnit.findMany({ orderBy: { serial: "asc" } });
    expect(units.map((u) => [u.serial, u.status])).toEqual([["IMEI1", "IN_STOCK"], ["IMEI2", "IN_STOCK"], ["IMEI3", "IN_STOCK"]]);
    expect(await s.db.stockMove.count({ where: { itemId: s.phone.id } })).toBe(3);

    // Wrong number of serials, or one already in stock, is refused - and nothing is saved.
    await expect(s.tx((tx) => receiveGoods(tx, s.a, { supplierId: s.supplier.id, branchId: s.hq.id, lines: [{ itemId: s.phone.id, qty: 2, unitCost: 1, serials: ["X1"] }] }))).rejects.toThrow(/one serial number per unit/);
    await expect(s.tx((tx) => receiveGoods(tx, s.a, { supplierId: s.supplier.id, branchId: s.hq.id, lines: [{ itemId: s.cable.id, qty: 1, unitCost: 1, serials: [] }, { itemId: s.phone.id, qty: 1, unitCost: 1, serials: ["IMEI1"] }] }))).rejects.toThrow(/already in stock/);
    expect(await s.level(s.cable.id, s.hq.id)).toBe(10);
  });

  it("fills a purchase order as goods arrive", async () => {
    const s = await shop();
    const po = await s.db.purchaseOrder.create({
      data: { tenantId: s.t.id, number: "PO-00001", supplierId: s.supplier.id, branchId: s.hq.id, status: "ORDERED", createdBy: "x", lines: { create: [{ tenantId: s.t.id, itemId: s.cable.id, qtyOrdered: 20, unitCost: "1000" }] } },
    });
    await s.tx((tx) => receiveGoods(tx, s.a, { supplierId: s.supplier.id, branchId: s.hq.id, orderId: po.id, lines: [{ itemId: s.cable.id, qty: 12, unitCost: 100000, serials: [] }] }));
    expect((await s.db.purchaseOrder.findUniqueOrThrow({ where: { id: po.id } })).status).toBe("PARTLY_RECEIVED");
    await s.tx((tx) => receiveGoods(tx, s.a, { supplierId: s.supplier.id, branchId: s.hq.id, orderId: po.id, lines: [{ itemId: s.cable.id, qty: 8, unitCost: 100000, serials: [] }] }));
    expect((await s.db.purchaseOrder.findUniqueOrThrow({ where: { id: po.id } })).status).toBe("RECEIVED");
  });

  it("moves stock and serials between branches", async () => {
    const s = await shop();
    await s.tx((tx) => receiveGoods(tx, s.a, { supplierId: s.supplier.id, branchId: s.hq.id, lines: [{ itemId: s.phone.id, qty: 2, unitCost: 15000000, serials: ["A1", "A2"] }, { itemId: s.cable.id, qty: 5, unitCost: 100000, serials: [] }] }));
    await expect(s.tx((tx) => sendTransfer(tx, s.a, { fromBranchId: s.hq.id, toBranchId: s.ikj.id, lines: [{ itemId: s.cable.id, qty: 6, serials: [] }] }))).rejects.toThrow(/only 5 in stock/);
    const tr = await s.tx((tx) => sendTransfer(tx, s.a, { fromBranchId: s.hq.id, toBranchId: s.ikj.id, lines: [{ itemId: s.phone.id, qty: 1, serials: ["a2"] }, { itemId: s.cable.id, qty: 3, serials: [] }] }));
    expect((await s.db.serialUnit.findFirstOrThrow({ where: { serial: "A2" } })).status).toBe("IN_TRANSIT");
    expect(await s.level(s.cable.id, s.hq.id)).toBe(2);
    expect(await s.level(s.cable.id, s.ikj.id)).toBe(0);
    await s.tx((tx) => finishTransfer(tx, s.a, tr.id, "receive"));
    const a2 = await s.db.serialUnit.findFirstOrThrow({ where: { serial: "A2" } });
    expect([a2.status, a2.branchId]).toEqual(["IN_STOCK", s.ikj.id]);
    expect(await s.level(s.cable.id, s.ikj.id)).toBe(3);
    expect(await s.level(s.phone.id, s.ikj.id)).toBe(1);
    await expect(s.tx((tx) => finishTransfer(tx, s.a, tr.id, "cancel"))).rejects.toThrow(/already received/);
  });

  it("posts a stock count: missing serials written off, quantities corrected", async () => {
    const s = await shop();
    await s.tx((tx) => receiveGoods(tx, s.a, { supplierId: s.supplier.id, branchId: s.hq.id, lines: [{ itemId: s.phone.id, qty: 3, unitCost: 15000000, serials: ["C1", "C2", "C3"] }, { itemId: s.cable.id, qty: 10, unitCost: 100000, serials: [] }] }));
    const count = await s.tx((tx) => startCount(tx, s.a, s.hq.id));
    await s.tx((tx) => recordCount(tx, s.a, count.id, s.phone.id, { serials: ["C1", "c3"] }));
    await s.tx((tx) => recordCount(tx, s.a, count.id, s.cable.id, { qty: 8 }));
    await s.tx((tx) => postCount(tx, s.a, count.id));
    expect((await s.db.serialUnit.findFirstOrThrow({ where: { serial: "C2" } })).status).toBe("MISSING");
    expect(await s.level(s.phone.id, s.hq.id)).toBe(2);
    expect(await s.level(s.cable.id, s.hq.id)).toBe(8);

    // Found again at the next count.
    const again = await s.tx((tx) => startCount(tx, s.a, s.hq.id));
    await s.tx((tx) => recordCount(tx, s.a, again.id, s.phone.id, { serials: ["C1", "C2", "C3"] }));
    await s.tx((tx) => postCount(tx, s.a, again.id));
    expect(await s.level(s.phone.id, s.hq.id)).toBe(3);

    // Adjustments: write off one serial, add found cables.
    await s.tx((tx) => adjustStock(tx, s.a, { itemId: s.phone.id, branchId: s.hq.id, qty: -1, serial: "C3", reason: "Screen cracked" }));
    await s.tx((tx) => adjustStock(tx, s.a, { itemId: s.cable.id, branchId: s.hq.id, qty: 2, reason: "Found in store room" }));
    expect(await s.level(s.phone.id, s.hq.id)).toBe(2);
    expect(await s.level(s.cable.id, s.hq.id)).toBe(10);
  });

  it("keeps inventory apart between clients", async () => {
    const a = await shop();
    const b = await shop();
    expect(await tenantDb(b.t.id).item.findUnique({ where: { id: a.phone.id } })).toBeNull();
    await expect(tenantTx(b.t.id, (tx) => receiveGoods(tx, b.a, { supplierId: a.supplier.id, branchId: a.hq.id, lines: [{ itemId: a.cable.id, qty: 1, unitCost: 1, serials: [] }] }))).rejects.toThrow(/supplier/);
  });
});
