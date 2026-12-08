import type { Prisma } from "@prisma/client";
import { changeStock } from "@/lib/inventory/stock";
import { fromKobo, toKobo } from "@/lib/money";
import { readSettings } from "@/lib/settings";
import { PERMISSIONS } from "@/lib/permissions";
import { needsApproval, priceSale, refundShare } from "./pricing";
import { RECEIPT_BLOCK, type OpenEvent, type ReturnEvent, type SaleEvent, type TillEvent } from "./events";

// The server side of the till: binding a device, handing out receipt
// numbers, and recording what tills send up. A sale made at the till has
// happened - money changed hands - so it is never refused here. Anything
// odd (stock below zero, a serial sold twice, a discount nobody approved)
// is recorded on the sale as a flag for a manager to look at.

type Tx = Prisma.TransactionClient;
export type TillUser = { tenantId: string; userId: string; userName: string };
export class TillError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

// ---------------------------------------------------------------- devices and numbers

export async function reserveBlock(tx: Tx, tillId: string) {
  const rows = await tx.$queryRaw<{ last: number }[]>`
    UPDATE "Till" SET "lastSeqIssued" = "lastSeqIssued" + ${RECEIPT_BLOCK}, "updatedAt" = now() WHERE id = ${tillId} RETURNING "lastSeqIssued" AS last`;
  if (!rows.length) throw new TillError("Till not found.", 404);
  return { from: rows[0].last - RECEIPT_BLOCK + 1, to: rows[0].last };
}

// Make this browser the till's device. Another device in use needs a
// take-over (by someone allowed to): its unused numbers are dropped and it
// stops selling once it next connects.
export async function bindTill(tx: Tx, u: TillUser, input: { tillId: string; deviceId: string; deviceName: string; takeOver: boolean; mayTakeOver: boolean }) {
  await tx.$queryRaw`SELECT id FROM "Till" WHERE id = ${input.tillId} FOR UPDATE`;
  const till = await tx.till.findUnique({ where: { id: input.tillId } });
  if (!till || !till.isActive) throw new TillError("This till is not set up or is switched off.", 404);
  if (till.deviceId && till.deviceId !== input.deviceId) {
    if (!input.takeOver) throw new TillError(`This till is in use on another device (${till.deviceName ?? "unnamed"}).`, 409);
    if (!input.mayTakeOver) throw new TillError("Only a manager can move this till to another device.", 403);
    await tx.auditLog.create({
      data: { tenantId: u.tenantId, actor: u.userName, action: "took over", entity: "till", entityId: till.id, details: `${till.code}: from ${till.deviceName ?? "another device"} to ${input.deviceName}` },
    });
  }
  await tx.till.update({ where: { id: till.id }, data: { deviceId: input.deviceId, deviceName: input.deviceName.slice(0, 80), boundAt: new Date() } });
  return reserveBlock(tx, till.id);
}

// ---------------------------------------------------------------- events

async function cashierOf(tx: Tx, cashierId: string) {
  const user = await tx.user.findUnique({ where: { id: cashierId }, include: { role: true } });
  if (!user) throw new TillError("Unknown cashier.");
  return user;
}

const userCan = async (tx: Tx, userId: string, perm: string) => {
  const u = await tx.user.findUnique({ where: { id: userId }, include: { role: true } });
  if (!u?.isActive) return false;
  return u.role.isOwner ? PERMISSIONS.some((p) => p.key === perm) : u.role.permissions.includes(perm);
};

async function openSession(tx: Tx, u: TillUser, e: OpenEvent) {
  if (await tx.tillSession.findUnique({ where: { id: e.id } })) return;
  const till = await tx.till.findUnique({ where: { id: e.tillId } });
  if (!till) throw new TillError("Till not found.", 404);
  const cashier = await cashierOf(tx, e.cashierId);
  await tx.tillSession.create({
    data: { id: e.id, tenantId: u.tenantId, tillId: till.id, branchId: till.branchId, openedById: cashier.id, openedByName: cashier.name, openedAt: e.openedAt, openingFloat: fromKobo(e.openingFloat) },
  });
}

async function sessionFor(tx: Tx, e: { sessionId: string; tillId: string }) {
  const session = await tx.tillSession.findUnique({ where: { id: e.sessionId } });
  if (!session || session.tillId !== e.tillId) throw new TillError("The till session for this sale hasn't arrived yet.", 409);
  return session;
}

// A receipt number already used (should never happen) still gets recorded.
async function freeReceiptNo(tx: Tx, receiptNo: string, flags: string[]) {
  let no = receiptNo;
  for (let i = 1; await tx.sale.findFirst({ where: { receiptNo: no }, select: { id: true } }); i++) no = `${receiptNo}/${i}`;
  if (no !== receiptNo) flags.push(`Receipt number ${receiptNo} was already used; recorded as ${no}`);
  return no;
}

async function recordSale(tx: Tx, u: TillUser, e: SaleEvent) {
  if (await tx.sale.findUnique({ where: { id: e.id }, select: { id: true } })) return; // already here
  const session = await sessionFor(tx, e);
  const cashier = await cashierOf(tx, e.cashierId);
  const tenant = await tx.tenant.findUniqueOrThrow({ where: { id: u.tenantId } });
  const settings = readSettings(tenant.settings);
  const items = new Map((await tx.item.findMany({ where: { id: { in: e.lines.map((l) => l.itemId) } } })).map((i) => [i.id, i]));
  const flags: string[] = [];

  const lines = e.lines.map((l) => {
    const item = items.get(l.itemId);
    if (!item) throw new TillError("An item on this sale doesn't exist.");
    return { ...l, item, vatExempt: item.vatExempt, serial: l.serial ? l.serial.trim().toUpperCase() : null };
  });
  const priced = priceSale(lines, settings);
  if (priced.total !== e.total) flags.push(`Till showed ${fromKobo(e.total)}, prices add up to ${fromKobo(priced.total)}`);
  const paid = e.payments.reduce((s, p) => s + p.amount, 0);
  if (paid < priced.total) flags.push(`Paid ${fromKobo(paid)} of ${fromKobo(priced.total)}`);

  // Discounts: up to the limit with pos.discount, beyond it only with a manager's approval.
  let approver: { id: string; name: string } | null = null;
  if (priced.discountTotal > 0) {
    const overLimit = needsApproval(lines, settings.maxDiscountPctWithoutApproval);
    const cashierMay = await userCan(tx, cashier.id, "pos.discount");
    if (e.approvedById) {
      const a = await tx.user.findUnique({ where: { id: e.approvedById } });
      if (a && (await userCan(tx, a.id, "pos.approveDiscount"))) approver = { id: a.id, name: a.name };
      else flags.push("Discount approved by someone not allowed to approve");
    }
    if ((overLimit || !cashierMay) && !approver) flags.push("Discount given without approval");
  }

  const customer = e.customer?.phone
    ? await tx.customer.upsert({
        where: { tenantId_phone: { tenantId: u.tenantId, phone: e.customer.phone } },
        create: { tenantId: u.tenantId, name: e.customer.name || e.customer.phone, phone: e.customer.phone },
        update: e.customer.name ? { name: e.customer.name } : {},
      })
    : null;

  const receiptNo = await freeReceiptNo(tx, e.receiptNo, flags);
  const sale = await tx.sale.create({
    data: {
      id: e.id,
      tenantId: u.tenantId,
      kind: "SALE",
      receiptNo,
      tillId: e.tillId,
      sessionId: session.id,
      branchId: session.branchId,
      cashierId: cashier.id,
      cashierName: cashier.name,
      customerId: customer?.id ?? null,
      customerName: e.customer?.name || null,
      customerPhone: e.customer?.phone || null,
      subtotal: fromKobo(priced.subtotal),
      discountTotal: fromKobo(priced.discountTotal),
      total: fromKobo(priced.total),
      vatTotal: fromKobo(priced.vatTotal),
      costTotal: "0",
      changeGiven: fromKobo(e.changeGiven),
      approvedById: approver?.id ?? null,
      approvedByName: approver?.name ?? null,
      notes: e.notes || null,
      custom: (e.custom ?? {}) as Prisma.InputJsonValue,
      soldAt: e.soldAt,
    },
  });
  await tx.payment.createMany({ data: e.payments.filter((p) => p.amount > 0).map((p) => ({ tenantId: u.tenantId, saleId: sale.id, method: p.method, amount: fromKobo(p.amount), reference: p.reference || null })) });

  let costTotal = 0;
  const ref = { refType: "sale", refId: sale.id, refNo: receiptNo };
  for (const [i, l] of lines.entries()) {
    const p = priced.lines[i];
    let unitCost = toKobo(l.item.avgCost);
    let unitId: string | null = null;
    let alreadyGone = false; // the same unit sold twice: it only left the shop once
    if (l.item.isSerialised) {
      if (!l.serial) flags.push(`${l.item.name} sold without a serial number`);
      else {
        const unit = await tx.serialUnit.findUnique({ where: { tenantId_itemId_serial: { tenantId: u.tenantId, itemId: l.item.id, serial: l.serial } } });
        if (!unit) flags.push(`${l.item.name}: serial ${l.serial} is not on record`);
        else {
          if (unit.status === "SOLD") {
            flags.push(`${l.item.name}: serial ${l.serial} was already sold (stock not reduced again)`);
            alreadyGone = true;
          }
          else if (unit.status !== "IN_STOCK" || unit.branchId !== session.branchId) flags.push(`${l.item.name}: serial ${l.serial} was not in stock at this branch`);
          unitCost = toKobo(unit.cost);
          if (!alreadyGone) unitId = unit.id;
        }
      }
    }
    costTotal += unitCost * l.qty;
    const line = await tx.saleLine.create({
      data: {
        tenantId: u.tenantId,
        saleId: sale.id,
        itemId: l.item.id,
        name: l.item.name,
        sku: l.item.sku,
        serial: l.serial,
        qty: l.qty,
        unitPrice: fromKobo(l.unitPrice),
        discount: fromKobo(l.discount),
        lineTotal: fromKobo(p.lineTotal),
        vatAmount: fromKobo(p.vatAmount),
        unitCost: fromKobo(unitCost),
        warrantyMonths: l.item.warrantyMonths,
      },
    });
    if (unitId) {
      // The warranty starts on the day of sale.
      const end = new Date(e.soldAt);
      end.setMonth(end.getMonth() + l.item.warrantyMonths);
      await tx.serialUnit.update({
        where: { id: unitId },
        data: { status: "SOLD", branchId: session.branchId, saleLineId: line.id, warrantyStart: l.item.warrantyMonths ? e.soldAt : null, warrantyEnd: l.item.warrantyMonths ? end : null },
      });
    }
    if (alreadyGone) continue;
    const left = await changeStock(tx, { tenantId: u.tenantId, userName: cashier.name }, { itemId: l.item.id, branchId: session.branchId, qty: -l.qty, kind: "SALE", unitCost, serial: l.serial, ...ref });
    if (left < 0) flags.push(`${l.item.name}: stock went below zero (${left})`);
  }
  await tx.sale.update({ where: { id: sale.id }, data: { costTotal: fromKobo(costTotal), flags } });
}

async function recordReturn(tx: Tx, u: TillUser, e: ReturnEvent) {
  if (await tx.sale.findUnique({ where: { id: e.id }, select: { id: true } })) return;
  const session = await sessionFor(tx, e);
  const cashier = await cashierOf(tx, e.cashierId);
  const original = await tx.sale.findUnique({ where: { id: e.originalSaleId }, include: { lines: true } });
  if (!original || original.kind !== "SALE") throw new TillError("The original sale was not found.");
  const flags: string[] = [];
  if (!(await userCan(tx, cashier.id, "pos.return"))) flags.push("Refund by someone not allowed to give refunds");

  const lines = e.lines.map((l) => {
    const sold = original.lines.find((x) => x.id === l.saleLineId);
    if (!sold) throw new TillError("A returned line is not on the original sale.");
    if (l.qty > sold.qty - sold.returnedQty) flags.push(`${sold.name}: returned ${l.qty}, only ${sold.qty - sold.returnedQty} left to return`);
    return { ...l, sold, ...refundShare(sold.qty, toKobo(sold.lineTotal), toKobo(sold.vatAmount), l.qty) };
  });
  const total = lines.reduce((s, l) => s + l.lineTotal, 0);
  const refunded = e.payments.reduce((s, p) => s + p.amount, 0);
  if (refunded !== total) flags.push(`Refunded ${fromKobo(refunded)}, the items come to ${fromKobo(total)}`);

  const receiptNo = await freeReceiptNo(tx, e.receiptNo, flags);
  const ret = await tx.sale.create({
    data: {
      id: e.id,
      tenantId: u.tenantId,
      kind: "RETURN",
      receiptNo,
      tillId: e.tillId,
      sessionId: session.id,
      branchId: session.branchId,
      cashierId: cashier.id,
      cashierName: cashier.name,
      customerId: original.customerId,
      customerName: original.customerName,
      customerPhone: original.customerPhone,
      originalSaleId: original.id,
      subtotal: fromKobo(total),
      discountTotal: "0",
      total: fromKobo(total),
      vatTotal: fromKobo(lines.reduce((s, l) => s + l.vatAmount, 0)),
      costTotal: fromKobo(lines.reduce((s, l) => s + toKobo(l.sold.unitCost) * l.qty, 0)),
      reason: e.reason,
      flags,
      soldAt: e.soldAt,
    },
  });
  await tx.payment.createMany({ data: e.payments.filter((p) => p.amount > 0).map((p) => ({ tenantId: u.tenantId, saleId: ret.id, method: p.method, amount: fromKobo(p.amount), reference: p.reference || null })) });

  const ref = { refType: "sale", refId: ret.id, refNo: receiptNo, note: e.reason };
  for (const l of lines) {
    await tx.saleLine.create({
      data: {
        tenantId: u.tenantId,
        saleId: ret.id,
        itemId: l.sold.itemId,
        name: l.sold.name,
        sku: l.sold.sku,
        serial: l.sold.serial,
        qty: l.qty,
        unitPrice: l.sold.unitPrice,
        discount: "0",
        lineTotal: fromKobo(l.lineTotal),
        vatAmount: fromKobo(l.vatAmount),
        unitCost: l.sold.unitCost,
        returnOfLineId: l.sold.id,
      },
    });
    await tx.saleLine.update({ where: { id: l.sold.id }, data: { returnedQty: { increment: l.qty } } });
    if (l.sold.serial) {
      const unit = await tx.serialUnit.findUnique({ where: { tenantId_itemId_serial: { tenantId: u.tenantId, itemId: l.sold.itemId, serial: l.sold.serial } } });
      if (unit) await tx.serialUnit.update({ where: { id: unit.id }, data: { status: "IN_STOCK", branchId: session.branchId, saleLineId: null, warrantyStart: null, warrantyEnd: null } });
    }
    await changeStock(tx, { tenantId: u.tenantId, userName: cashier.name }, { itemId: l.sold.itemId, branchId: session.branchId, qty: l.qty, kind: "RETURN", unitCost: toKobo(l.sold.unitCost), serial: l.sold.serial, ...ref });
  }
}

export async function applyEvent(tx: Tx, u: TillUser, e: TillEvent) {
  if (e.type === "open") return openSession(tx, u, e);
  if (e.type === "sale") return recordSale(tx, u, e);
  return recordReturn(tx, u, e);
}

// ---------------------------------------------------------------- reports and day end

export async function sessionSummary(tx: Tx, sessionId: string) {
  const session = await tx.tillSession.findUnique({ where: { id: sessionId }, include: { till: { include: { branch: true } } } });
  if (!session) throw new TillError("Till session not found.", 404);
  const sales = await tx.sale.findMany({ where: { sessionId }, include: { payments: true } });
  const byMethod: Record<string, { sales: number; refunds: number }> = {};
  let salesCount = 0, returnsCount = 0, salesTotal = 0, refundsTotal = 0, discounts = 0, vat = 0, flagged = 0, change = 0;
  for (const s of sales) {
    const sign = s.kind === "SALE" ? 1 : -1;
    if (s.kind === "SALE") {
      salesCount++;
      salesTotal += toKobo(s.total);
      discounts += toKobo(s.discountTotal);
    } else {
      returnsCount++;
      refundsTotal += toKobo(s.total);
    }
    vat += sign * toKobo(s.vatTotal);
    change += toKobo(s.changeGiven);
    if (s.flags.length) flagged++;
    for (const p of s.payments) {
      const m = (byMethod[p.method] ??= { sales: 0, refunds: 0 });
      if (s.kind === "SALE") m.sales += toKobo(p.amount);
      else m.refunds += toKobo(p.amount);
    }
  }
  const cash = byMethod.CASH ?? { sales: 0, refunds: 0 };
  const expectedCash = toKobo(session.openingFloat) + cash.sales - cash.refunds;
  return { session, salesCount, returnsCount, salesTotal, refundsTotal, net: salesTotal - refundsTotal, discounts, vat, flagged, byMethod, expectedCash, change };
}
export type SessionSummary = Awaited<ReturnType<typeof sessionSummary>>;

export async function closeSession(tx: Tx, u: TillUser, input: { sessionId: string; countedCash: number; notes?: string | null }) {
  await tx.$queryRaw`SELECT id FROM "TillSession" WHERE id = ${input.sessionId} FOR UPDATE`;
  const sum = await sessionSummary(tx, input.sessionId);
  if (sum.session.status === "CLOSED") throw new TillError("This till session is already closed.", 409);
  const summary = { ...sum, session: undefined, countedCash: input.countedCash, variance: input.countedCash - sum.expectedCash };
  await tx.tillSession.update({
    where: { id: input.sessionId },
    data: {
      status: "CLOSED",
      closedById: u.userId,
      closedByName: u.userName,
      closedAt: new Date(),
      expectedCash: fromKobo(sum.expectedCash),
      countedCash: fromKobo(input.countedCash),
      closeNotes: input.notes || null,
      summary: summary as unknown as Prisma.InputJsonValue,
    },
  });
  await tx.auditLog.create({
    data: { tenantId: u.tenantId, actor: u.userName, action: "closed", entity: "till session", entityId: input.sessionId, details: `${sum.session.till.code}: expected ${fromKobo(sum.expectedCash)}, counted ${fromKobo(input.countedCash)}` },
  });
  return summary;
}
