import { expect, it } from "vitest";
import { tenantDb, tenantTx } from "@/lib/db";
import { receiveGoods } from "@/lib/inventory/stock";
import { applyEvent, bindTill, closeSession, reserveBlock, sessionSummary } from "@/lib/pos/server";
import { tillEvent, type TillEvent } from "@/lib/pos/events";
import { formatReceiptNo } from "@/lib/pos/pricing";
import { describeDb, makeTenant } from "./helpers";

let n = 0;
const uid = () => `test-${Date.now()}-${++n}`;

async function store() {
  const t = await makeTenant(["pos"]);
  const db = tenantDb(t.id);
  const branch = await db.branch.findFirstOrThrow();
  const owner = await db.user.findFirstOrThrow();
  const cashierRole = await db.role.findFirstOrThrow({ where: { name: "Cashier" } });
  const cashier = await db.user.create({ data: { tenantId: t.id, name: "Ada Cashier", email: "ada@x.test", passwordHash: "x", roleId: cashierRole.id } });
  const supplier = await db.supplier.create({ data: { tenantId: t.id, name: "LG" } });
  const tv = await db.item.create({ data: { tenantId: t.id, sku: "LG-43", name: "LG 43in TV", isSerialised: true, warrantyMonths: 24, sellPrice: "250000" } });
  const remote = await db.item.create({ data: { tenantId: t.id, sku: "RMT", name: "Remote", sellPrice: "5000" } });
  const u = { tenantId: t.id, userId: owner.id, userName: owner.name };
  await tenantTx(t.id, (tx) => receiveGoods(tx, { tenantId: t.id, userName: "x" }, { supplierId: supplier.id, branchId: branch.id, lines: [{ itemId: tv.id, qty: 2, unitCost: 18000000, serials: ["TV1", "TV2"] }, { itemId: remote.id, qty: 1, unitCost: 200000, serials: [] }] }));
  const till = await db.till.create({ data: { tenantId: t.id, branchId: branch.id, code: "HQ1", name: "Till 1" } });
  const send = (e: TillEvent) => tenantTx(t.id, (tx) => applyEvent(tx, u, tillEvent.parse(JSON.parse(JSON.stringify(e)))));
  const sessionId = uid();
  await send({ type: "open", id: sessionId, tillId: till.id, openedAt: new Date(), openingFloat: 2000000, cashierId: cashier.id });
  return { t, db, branch, owner, cashier, tv, remote, till, u, send, sessionId };
}

describeDb("POS", () => {
  it("hands out receipt numbers in blocks that never overlap, and binds one device", async () => {
    const s = await store();
    const b1 = await tenantTx(s.t.id, (tx) => bindTill(tx, s.u, { tillId: s.till.id, deviceId: "dev-A", deviceName: "Front desk PC", takeOver: false, mayTakeOver: false }));
    const b2 = await tenantTx(s.t.id, (tx) => reserveBlock(tx, s.till.id));
    expect(b1).toEqual({ from: 1, to: 200 });
    expect(b2).toEqual({ from: 201, to: 400 });
    await expect(tenantTx(s.t.id, (tx) => bindTill(tx, s.u, { tillId: s.till.id, deviceId: "dev-B", deviceName: "Phone", takeOver: false, mayTakeOver: true }))).rejects.toThrow(/in use on another device/);
    await expect(tenantTx(s.t.id, (tx) => bindTill(tx, s.u, { tillId: s.till.id, deviceId: "dev-B", deviceName: "Phone", takeOver: true, mayTakeOver: false }))).rejects.toThrow(/Only a manager/);
    const b3 = await tenantTx(s.t.id, (tx) => bindTill(tx, s.u, { tillId: s.till.id, deviceId: "dev-B", deviceName: "Phone", takeOver: true, mayTakeOver: true }));
    expect(b3.from).toBe(401);
    expect(formatReceiptNo("HQ1", 7)).toBe("HQ1-000007");
  });

  it("records a sale once, sells the serial, starts its warranty, and takes stock", async () => {
    const s = await store();
    const soldAt = new Date("2026-12-01T10:00:00Z");
    const sale: TillEvent = {
      type: "sale", id: uid(), tillId: s.till.id, sessionId: s.sessionId, cashierId: s.cashier.id, receiptNo: "HQ1-000001", soldAt,
      customer: { name: "Bola Ade", phone: "08031234567" },
      lines: [{ itemId: s.tv.id, qty: 1, unitPrice: 25000000, discount: 0, serial: "tv1" }, { itemId: s.remote.id, qty: 1, unitPrice: 500000, discount: 0 }],
      payments: [{ method: "CARD", amount: 20000000, reference: "POS 1234" }, { method: "CASH", amount: 5500000 }],
      changeGiven: 0, total: 25500000,
    };
    await s.send(sale);
    await s.send(sale); // sent twice (e.g. the connection dropped before the reply): still one sale
    const sales = await s.db.sale.findMany({ include: { lines: true, payments: true } });
    expect(sales).toHaveLength(1);
    expect(sales[0].flags).toEqual([]);
    expect(Number(sales[0].total)).toBe(255000);
    expect(Number(sales[0].vatTotal)).toBeCloseTo(17790.7, 1); // 7.5% inside 255,000
    expect(Number(sales[0].costTotal)).toBe(182000);
    expect(sales[0].payments).toHaveLength(2);
    const unit = await s.db.serialUnit.findFirstOrThrow({ where: { serial: "TV1" } });
    expect(unit.status).toBe("SOLD");
    expect(unit.warrantyEnd?.toISOString()).toBe("2028-12-01T10:00:00.000Z");
    expect((await s.db.customer.findFirstOrThrow()).name).toBe("Bola Ade");
    expect((await s.db.stockLevel.findUniqueOrThrow({ where: { itemId_branchId: { itemId: s.remote.id, branchId: s.branch.id } } })).qty).toBe(0);
  });

  it("never refuses a sale made offline, but flags what a manager must check", async () => {
    const s = await store();
    const base = { type: "sale" as const, tillId: s.till.id, sessionId: s.sessionId, cashierId: s.cashier.id, soldAt: new Date(), changeGiven: 0 };
    // Two tills sold the same TV and the last remote while offline; the cashier gave 20% off alone.
    await s.send({ ...base, id: uid(), receiptNo: "HQ1-000001", lines: [{ itemId: s.remote.id, qty: 2, unitPrice: 500000, discount: 0 }], payments: [{ method: "CASH", amount: 1000000 }], total: 1000000 });
    await s.send({ ...base, id: uid(), receiptNo: "HQ1-000002", lines: [{ itemId: s.tv.id, qty: 1, unitPrice: 25000000, discount: 5000000, serial: "TV2" }], payments: [{ method: "TRANSFER", amount: 20000000 }], total: 20000000 });
    await s.send({ ...base, id: uid(), receiptNo: "HQ1-000003", lines: [{ itemId: s.tv.id, qty: 1, unitPrice: 25000000, discount: 0, serial: "TV2" }], payments: [{ method: "CASH", amount: 25000000 }], total: 25000000 });
    const flags = (await s.db.sale.findMany({ orderBy: { receiptNo: "asc" } })).map((x) => x.flags);
    expect(flags[0][0]).toMatch(/stock went below zero/);
    expect(flags[1]).toContain("Discount given without approval");
    expect(flags[2].join()).toMatch(/TV2 was already sold/);

    // With a manager's approval the same discount is fine.
    await s.send({ ...base, id: uid(), receiptNo: "HQ1-000004", approvedById: s.owner.id, lines: [{ itemId: s.tv.id, qty: 1, unitPrice: 25000000, discount: 5000000, serial: "TV1" }], payments: [{ method: "CASH", amount: 20000000 }], total: 20000000 });
    const ok = await s.db.sale.findFirstOrThrow({ where: { receiptNo: "HQ1-000004" } });
    expect(ok.flags, ok.flags.join("; ")).toEqual([]);
    expect(ok.approvedByName).toBe(s.owner.name);
  });

  it("takes a return by serial number, puts the unit back in stock, and closes the day", async () => {
    const s = await store();
    const saleId = uid();
    await s.send({ type: "sale", id: saleId, tillId: s.till.id, sessionId: s.sessionId, cashierId: s.cashier.id, receiptNo: "HQ1-000001", soldAt: new Date(), lines: [{ itemId: s.tv.id, qty: 1, unitPrice: 25000000, discount: 0, serial: "TV1" }], payments: [{ method: "CASH", amount: 25000000 }], changeGiven: 0, total: 25000000 });
    const line = await s.db.saleLine.findFirstOrThrow({ where: { saleId } });
    // The cashier role can't refund; the owner (a manager) does it.
    await s.send({ type: "return", id: uid(), tillId: s.till.id, sessionId: s.sessionId, cashierId: s.owner.id, receiptNo: "HQ1-000002", soldAt: new Date(), originalSaleId: saleId, lines: [{ saleLineId: line.id, qty: 1 }], payments: [{ method: "CASH", amount: 25000000 }], reason: "Dead pixels" });
    const unit = await s.db.serialUnit.findFirstOrThrow({ where: { serial: "TV1" } });
    expect([unit.status, unit.warrantyEnd]).toEqual(["IN_STOCK", null]);
    expect((await s.db.saleLine.findUniqueOrThrow({ where: { id: line.id } })).returnedQty).toBe(1);
    const ret = await s.db.sale.findFirstOrThrow({ where: { kind: "RETURN" } });
    expect(ret.flags).toEqual([]);

    const sum = await tenantTx(s.t.id, (tx) => sessionSummary(tx, s.sessionId));
    expect([sum.salesCount, sum.returnsCount, sum.net]).toEqual([1, 1, 0]);
    expect(sum.expectedCash).toBe(2000000); // float 20,000 + 250,000 - 250,000
    const closed = await tenantTx(s.t.id, (tx) => closeSession(tx, s.u, { sessionId: s.sessionId, countedCash: 1950000 }));
    expect(closed.variance).toBe(-50000);
    await expect(tenantTx(s.t.id, (tx) => closeSession(tx, s.u, { sessionId: s.sessionId, countedCash: 0 }))).rejects.toThrow(/already closed/);
  });
});
