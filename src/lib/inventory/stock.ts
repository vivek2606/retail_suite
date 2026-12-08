import type { Prisma, StockMoveKind } from "@prisma/client";
import { nextDocNo } from "@/lib/docno";
import { fromKobo, toKobo } from "@/lib/money";

// Every change to stock goes through here, inside one transaction per
// document, so StockLevel, StockMove and SerialUnit always agree.
// Errors meant for the user are thrown as StockError with a plain message.

type Tx = Prisma.TransactionClient;
export type Actor = { tenantId: string; userName: string };
export class StockError extends Error {}

const fail = (msg: string): never => {
  throw new StockError(msg);
};

export async function changeStock(
  tx: Tx,
  a: Actor,
  m: { itemId: string; branchId: string; qty: number; kind: StockMoveKind; unitCost: number; serial?: string | null; refType?: string; refId?: string; refNo?: string; note?: string | null },
) {
  const level = await tx.stockLevel.upsert({
    where: { itemId_branchId: { itemId: m.itemId, branchId: m.branchId } },
    create: { tenantId: a.tenantId, itemId: m.itemId, branchId: m.branchId, qty: m.qty },
    update: { qty: { increment: m.qty } },
  });
  await tx.stockMove.create({
    data: {
      tenantId: a.tenantId,
      itemId: m.itemId,
      branchId: m.branchId,
      qty: m.qty,
      kind: m.kind,
      unitCost: fromKobo(m.unitCost),
      serial: m.serial ?? null,
      refType: m.refType ?? null,
      refId: m.refId ?? null,
      refNo: m.refNo ?? null,
      note: m.note ?? null,
      userName: a.userName,
    },
  });
  return level.qty;
}

// Locks the item row so two receipts can't both read the old average cost.
async function lockItem(tx: Tx, itemId: string) {
  await tx.$queryRaw`SELECT id FROM "Item" WHERE id = ${itemId} FOR UPDATE`;
  return tx.item.findUniqueOrThrow({ where: { id: itemId } });
}

export const cleanSerials = (list: string[]) => list.map((s) => s.trim().toUpperCase()).filter(Boolean);

function checkLineSerials(item: { name: string; isSerialised: boolean }, qty: number, serials: string[]) {
  if (!Number.isInteger(qty) || qty <= 0) fail(`${item.name}: enter a quantity of 1 or more.`);
  if (item.isSerialised) {
    if (serials.length !== qty) fail(`${item.name}: enter one serial number per unit (${qty} needed, ${serials.length} given).`);
    const dup = serials.find((s, i) => serials.indexOf(s) !== i);
    if (dup) fail(`${item.name}: serial ${dup} is entered twice.`);
  } else if (serials.length) fail(`${item.name} has no serial numbers - leave them empty.`);
}

// ---------------------------------------------------------------- receiving

export type ReceiveInput = {
  supplierId: string;
  branchId: string;
  orderId?: string | null;
  supplierInvoice?: string | null;
  notes?: string | null;
  lines: { itemId: string; qty: number; unitCost: number; serials: string[] }[];
};

export async function receiveGoods(tx: Tx, a: Actor, input: ReceiveInput) {
  if (!input.lines.length) fail("Add at least one item.");
  const supplier = await tx.supplier.findUnique({ where: { id: input.supplierId } });
  if (!supplier) fail("Pick the supplier.");
  const branch = await tx.branch.findUnique({ where: { id: input.branchId } });
  if (!branch?.isActive) fail("Pick the branch receiving the goods.");
  const order = input.orderId ? await tx.purchaseOrder.findUnique({ where: { id: input.orderId }, include: { lines: true } }) : null;
  if (input.orderId) {
    if (!order) fail("Purchase order not found.");
    if (order!.status !== "ORDERED" && order!.status !== "PARTLY_RECEIVED") fail(`${order!.number} is not waiting for goods.`);
    if (order!.supplierId !== input.supplierId || order!.branchId !== input.branchId) fail(`${order!.number} is for another supplier or branch.`);
  }

  const number = await nextDocNo(tx, a.tenantId, "goodsReceipt");
  const lines = input.lines.map((l) => ({ ...l, serials: cleanSerials(l.serials) }));
  const total = lines.reduce((s, l) => s + l.qty * l.unitCost, 0);
  const receipt = await tx.goodsReceipt.create({
    data: {
      tenantId: a.tenantId,
      number,
      supplierId: input.supplierId,
      branchId: input.branchId,
      orderId: order?.id ?? null,
      supplierInvoice: input.supplierInvoice || null,
      notes: input.notes || null,
      total: fromKobo(total),
      receivedBy: a.userName,
    },
  });

  for (const l of lines) {
    if (l.unitCost < 0) fail("Cost can't be negative.");
    const item = await lockItem(tx, l.itemId);
    checkLineSerials(item, l.qty, l.serials);

    // Weighted average cost over everything on hand in the business.
    const onHand = Math.max(0, (await tx.stockLevel.aggregate({ where: { itemId: item.id }, _sum: { qty: true } }))._sum.qty ?? 0);
    const avg = Math.round((onHand * toKobo(item.avgCost) + l.qty * l.unitCost) / (onHand + l.qty));
    await tx.item.update({ where: { id: item.id }, data: { avgCost: fromKobo(avg) } });

    await tx.goodsReceiptLine.create({ data: { tenantId: a.tenantId, receiptId: receipt.id, itemId: item.id, qty: l.qty, unitCost: fromKobo(l.unitCost), serials: l.serials } });
    const ref = { refType: "receipt", refId: receipt.id, refNo: number };
    if (item.isSerialised) {
      for (const serial of l.serials) {
        const unit = await tx.serialUnit.findUnique({ where: { tenantId_itemId_serial: { tenantId: a.tenantId, itemId: item.id, serial } } });
        if (unit && (unit.status === "IN_STOCK" || unit.status === "IN_TRANSIT")) fail(`${item.name}: serial ${serial} is already in stock.`);
        const data = { status: "IN_STOCK" as const, branchId: input.branchId, cost: fromKobo(l.unitCost), receiptId: receipt.id, saleLineId: null, warrantyStart: null, warrantyEnd: null };
        if (unit) await tx.serialUnit.update({ where: { id: unit.id }, data });
        else await tx.serialUnit.create({ data: { ...data, tenantId: a.tenantId, itemId: item.id, serial } });
        await changeStock(tx, a, { itemId: item.id, branchId: input.branchId, qty: 1, kind: "RECEIVE", unitCost: l.unitCost, serial, ...ref });
      }
    } else {
      await changeStock(tx, a, { itemId: item.id, branchId: input.branchId, qty: l.qty, kind: "RECEIVE", unitCost: l.unitCost, ...ref });
    }
  }

  if (order) {
    // Count what arrived against the order's lines, item by item.
    const left = new Map<string, number>();
    for (const l of lines) left.set(l.itemId, (left.get(l.itemId) ?? 0) + l.qty);
    for (const ol of order.lines) {
      const take = Math.min(left.get(ol.itemId) ?? 0, Math.max(0, ol.qtyOrdered - ol.qtyReceived));
      if (take > 0) {
        await tx.purchaseOrderLine.update({ where: { id: ol.id }, data: { qtyReceived: { increment: take } } });
        left.set(ol.itemId, (left.get(ol.itemId) ?? 0) - take);
      }
    }
    const fresh = await tx.purchaseOrderLine.findMany({ where: { orderId: order.id } });
    const done = fresh.every((ol) => ol.qtyReceived >= ol.qtyOrdered);
    await tx.purchaseOrder.update({ where: { id: order.id }, data: { status: done ? "RECEIVED" : "PARTLY_RECEIVED" } });
  }
  return receipt;
}

// ---------------------------------------------------------------- transfers

export type TransferInput = { fromBranchId: string; toBranchId: string; notes?: string | null; lines: { itemId: string; qty: number; serials: string[] }[] };

export async function sendTransfer(tx: Tx, a: Actor, input: TransferInput) {
  if (!input.lines.length) fail("Add at least one item.");
  if (input.fromBranchId === input.toBranchId) fail("Pick two different branches.");
  const branches = await tx.branch.findMany({ where: { id: { in: [input.fromBranchId, input.toBranchId] }, isActive: true } });
  if (branches.length !== 2) fail("Pick the branches.");
  const number = await nextDocNo(tx, a.tenantId, "transfer");
  const lines = input.lines.map((l) => ({ ...l, serials: cleanSerials(l.serials) }));
  const transfer = await tx.transfer.create({ data: { tenantId: a.tenantId, number, fromBranchId: input.fromBranchId, toBranchId: input.toBranchId, notes: input.notes || null, sentBy: a.userName } });
  const ref = { refType: "transfer", refId: transfer.id, refNo: number };

  for (const l of lines) {
    const item = await tx.item.findUniqueOrThrow({ where: { id: l.itemId } });
    checkLineSerials(item, l.qty, l.serials);
    await tx.transferLine.create({ data: { tenantId: a.tenantId, transferId: transfer.id, itemId: item.id, qty: l.qty, serials: l.serials } });
    if (item.isSerialised) {
      for (const serial of l.serials) {
        const unit = await tx.serialUnit.findUnique({ where: { tenantId_itemId_serial: { tenantId: a.tenantId, itemId: item.id, serial } } });
        if (!unit || unit.status !== "IN_STOCK" || unit.branchId !== input.fromBranchId) fail(`${item.name}: serial ${serial} is not in stock at the sending branch.`);
        await tx.serialUnit.update({ where: { id: unit!.id }, data: { status: "IN_TRANSIT" } });
        await changeStock(tx, a, { itemId: item.id, branchId: input.fromBranchId, qty: -1, kind: "TRANSFER_OUT", unitCost: toKobo(unit!.cost), serial, ...ref });
      }
    } else {
      const level = await tx.stockLevel.findUnique({ where: { itemId_branchId: { itemId: item.id, branchId: input.fromBranchId } } });
      if ((level?.qty ?? 0) < l.qty) fail(`${item.name}: only ${level?.qty ?? 0} in stock at the sending branch.`);
      await changeStock(tx, a, { itemId: item.id, branchId: input.fromBranchId, qty: -l.qty, kind: "TRANSFER_OUT", unitCost: toKobo(item.avgCost), ...ref });
    }
  }
  return transfer;
}

// Goods arrive (receive) or the transfer is called off (cancel - they go back).
export async function finishTransfer(tx: Tx, a: Actor, transferId: string, how: "receive" | "cancel") {
  await tx.$queryRaw`SELECT id FROM "Transfer" WHERE id = ${transferId} FOR UPDATE`;
  const t = await tx.transfer.findUnique({ where: { id: transferId }, include: { lines: true } });
  if (!t) fail("Transfer not found.");
  if (t!.status !== "IN_TRANSIT") fail(`${t!.number} is already ${t!.status === "RECEIVED" ? "received" : "cancelled"}.`);
  const branchId = how === "receive" ? t!.toBranchId : t!.fromBranchId;
  const ref = { refType: "transfer", refId: t!.id, refNo: t!.number, note: how === "cancel" ? "Transfer cancelled" : null };
  for (const l of t!.lines) {
    const item = await tx.item.findUniqueOrThrow({ where: { id: l.itemId } });
    if (item.isSerialised) {
      for (const serial of l.serials) {
        const unit = await tx.serialUnit.findUniqueOrThrow({ where: { tenantId_itemId_serial: { tenantId: a.tenantId, itemId: item.id, serial } } });
        await tx.serialUnit.update({ where: { id: unit.id }, data: { status: "IN_STOCK", branchId } });
        await changeStock(tx, a, { itemId: item.id, branchId, qty: 1, kind: "TRANSFER_IN", unitCost: toKobo(unit.cost), serial, ...ref });
      }
    } else {
      await changeStock(tx, a, { itemId: item.id, branchId, qty: l.qty, kind: "TRANSFER_IN", unitCost: toKobo(item.avgCost), ...ref });
    }
  }
  return tx.transfer.update({
    where: { id: t!.id },
    data: how === "receive" ? { status: "RECEIVED", receivedBy: a.userName, receivedAt: new Date() } : { status: "CANCELLED", receivedBy: a.userName, receivedAt: new Date() },
  });
}

// ---------------------------------------------------------------- counts and adjustments

export async function startCount(tx: Tx, a: Actor, branchId: string, notes?: string | null) {
  const branch = await tx.branch.findUnique({ where: { id: branchId } });
  if (!branch?.isActive) fail("Pick the branch.");
  const number = await nextDocNo(tx, a.tenantId, "stockCount");
  return tx.stockCount.create({ data: { tenantId: a.tenantId, number, branchId, notes: notes || null, startedBy: a.userName } });
}

// Record what was found for one item (replaces an earlier entry for it).
export async function recordCount(tx: Tx, a: Actor, countId: string, itemId: string, counted: { qty?: number; serials?: string[] }) {
  const count = await tx.stockCount.findUnique({ where: { id: countId } });
  if (!count || count.status !== "OPEN") fail("This count is closed.");
  const item = await tx.item.findUnique({ where: { id: itemId } });
  if (!item) fail("Item not found.");
  const serials = cleanSerials(counted.serials ?? []);
  const qty = item!.isSerialised ? new Set(serials).size : counted.qty;
  if (qty === undefined || !Number.isInteger(qty) || qty < 0) fail(`${item!.name}: enter the number counted.`);
  const level = await tx.stockLevel.findUnique({ where: { itemId_branchId: { itemId, branchId: count!.branchId } } });
  return tx.stockCountLine.upsert({
    where: { countId_itemId: { countId, itemId } },
    create: { tenantId: a.tenantId, countId, itemId, expectedQty: level?.qty ?? 0, countedQty: qty, countedSerials: [...new Set(serials)] },
    update: { countedQty: qty, countedSerials: [...new Set(serials)], expectedQty: level?.qty ?? 0 },
  });
}

// Make stock match the count. Items not counted are left as they are.
export async function postCount(tx: Tx, a: Actor, countId: string) {
  await tx.$queryRaw`SELECT id FROM "StockCount" WHERE id = ${countId} FOR UPDATE`;
  const count = await tx.stockCount.findUnique({ where: { id: countId }, include: { lines: true } });
  if (!count || count.status !== "OPEN") fail("This count is already closed.");
  if (!count!.lines.length) fail("Nothing has been counted yet.");
  const ref = { refType: "count", refId: count!.id, refNo: count!.number };
  const branchId = count!.branchId;

  for (const line of count!.lines) {
    const item = await tx.item.findUniqueOrThrow({ where: { id: line.itemId } });
    const level = await tx.stockLevel.findUnique({ where: { itemId_branchId: { itemId: item.id, branchId } } });
    const expected = level?.qty ?? 0;
    if (item.isSerialised) {
      const found = new Set(line.countedSerials);
      const onRecord = await tx.serialUnit.findMany({ where: { itemId: item.id, branchId, status: "IN_STOCK" } });
      for (const s of found) {
        if (onRecord.some((u) => u.serial === s)) continue;
        const unit = await tx.serialUnit.findUnique({ where: { tenantId_itemId_serial: { tenantId: a.tenantId, itemId: item.id, serial: s } } });
        if (!unit) fail(`${item.name}: serial ${s} has never been received. Receive it first, then post the count.`);
        if (unit!.status !== "MISSING") fail(`${item.name}: serial ${s} is on record as ${unit!.status === "SOLD" ? "sold" : unit!.status === "IN_TRANSIT" ? "in transit" : "at another branch"}. Sort that out first.`);
        // Found again.
        await tx.serialUnit.update({ where: { id: unit!.id }, data: { status: "IN_STOCK", branchId } });
        await changeStock(tx, a, { itemId: item.id, branchId, qty: 1, kind: "COUNT", unitCost: toKobo(unit!.cost), serial: s, ...ref, note: "Found at count" });
      }
      for (const u of onRecord.filter((u) => !found.has(u.serial))) {
        await tx.serialUnit.update({ where: { id: u.id }, data: { status: "MISSING" } });
        await changeStock(tx, a, { itemId: item.id, branchId, qty: -1, kind: "COUNT", unitCost: toKobo(u.cost), serial: u.serial, ...ref, note: "Not found at count" });
      }
    } else {
      const diff = (line.countedQty ?? 0) - expected;
      if (diff) await changeStock(tx, a, { itemId: item.id, branchId, qty: diff, kind: "COUNT", unitCost: toKobo(item.avgCost), ...ref });
    }
    await tx.stockCountLine.update({ where: { id: line.id }, data: { expectedQty: expected } });
  }
  return tx.stockCount.update({ where: { id: count!.id }, data: { status: "POSTED", postedBy: a.userName, postedAt: new Date() } });
}

// A one-off correction: damaged, lost, found. Serialised units can only be
// written off here (new units come in through goods received).
export async function adjustStock(tx: Tx, a: Actor, input: { itemId: string; branchId: string; qty: number; serial?: string | null; reason: string }) {
  const item = await tx.item.findUnique({ where: { id: input.itemId } });
  if (!item) fail("Pick the item.");
  if (!input.reason.trim()) fail("Say why (damaged, lost, found...).");
  const ref = { refType: "adjustment", note: input.reason.trim() };
  if (item!.isSerialised) {
    const serial = cleanSerials([input.serial ?? ""])[0];
    if (!serial) fail(`${item!.name}: enter the serial number to write off.`);
    const unit = await tx.serialUnit.findUnique({ where: { tenantId_itemId_serial: { tenantId: a.tenantId, itemId: item!.id, serial } } });
    if (!unit || unit.status !== "IN_STOCK" || unit.branchId !== input.branchId) fail(`Serial ${serial} is not in stock at this branch.`);
    await tx.serialUnit.update({ where: { id: unit!.id }, data: { status: "MISSING" } });
    return changeStock(tx, a, { itemId: item!.id, branchId: input.branchId, qty: -1, kind: "ADJUST", unitCost: toKobo(unit!.cost), serial, ...ref });
  }
  if (!Number.isInteger(input.qty) || input.qty === 0) fail("Enter how many to add (e.g. 2) or remove (e.g. -2).");
  return changeStock(tx, a, { itemId: item!.id, branchId: input.branchId, qty: input.qty, kind: "ADJUST", unitCost: toKobo(item!.avgCost), ...ref });
}
