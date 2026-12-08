"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePermission, type TenantContext } from "@/lib/session";
import { tenantTx } from "@/lib/db";
import { audit } from "@/lib/audit";
import { activeFields, readCustomFields } from "@/lib/custom-fields";
import { fromKobo, nairaToKobo } from "@/lib/money";
import { nextDocNo } from "@/lib/docno";
import { adjustStock, finishTransfer, postCount, receiveGoods, recordCount, sendTransfer, startCount, StockError, type Actor } from "@/lib/inventory/stock";
import type { FormState } from "@/components/ui";

const actor = (ctx: TenantContext): Actor => ({ tenantId: ctx.tenant.id, userName: ctx.user.name });
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

// Runs stock work in one transaction; a StockError becomes the form's message.
async function stockWork<T>(ctx: TenantContext, fn: Parameters<typeof tenantTx<T>>[1]): Promise<{ ok: T } | { error: string }> {
  try {
    return { ok: await tenantTx(ctx.tenant.id, fn) };
  } catch (e) {
    if (e instanceof StockError) return { error: e.message };
    throw e;
  }
}

const linesSchema = z.array(z.object({ itemId: z.string().min(1), qty: z.number().int(), unitCost: z.number().optional(), serials: z.array(z.string()).default([]) }));
function readLines(fd: FormData) {
  try {
    const p = linesSchema.safeParse(JSON.parse(String(fd.get("lines") ?? "[]")));
    return p.success ? p.data : null;
  } catch {
    return null;
  }
}

const mustBranch = (ctx: TenantContext, branchId: string) => {
  if (!ctx.inBranch(branchId)) throw new StockError("You don't work at that branch.");
};

// ---------------------------------------------------------------- items

const itemSchema = z.object({
  sku: z.string().trim().toUpperCase().min(1, "Enter the SKU (your item code).").max(40),
  barcode: z.string().trim().max(60),
  name: z.string().trim().min(2, "Enter the item name.").max(120),
  brand: z.string().trim().max(60),
  category: z.string().trim().max(60),
  isSerialised: z.boolean(),
  warrantyMonths: z.coerce.number().int().min(0).max(120),
  sellPrice: z.number().min(0, "Enter the selling price."),
  vatExempt: z.boolean(),
  reorderLevel: z.coerce.number().int().min(0),
  isActive: z.boolean(),
});

export async function saveItem(id: string | null, _prev: FormState | undefined, fd: FormData): Promise<FormState> {
  const ctx = await requirePermission("inventory.items");
  const p = itemSchema.safeParse({
    sku: str(fd, "sku"),
    barcode: str(fd, "barcode"),
    name: str(fd, "name"),
    brand: str(fd, "brand"),
    category: str(fd, "category"),
    isSerialised: fd.get("isSerialised") === "on",
    warrantyMonths: str(fd, "warrantyMonths") || 0,
    sellPrice: nairaToKobo(str(fd, "sellPrice")) / 100,
    vatExempt: fd.get("vatExempt") === "on",
    reorderLevel: str(fd, "reorderLevel") || 0,
    isActive: fd.get("isActive") !== "off",
  });
  if (!p.success) return { error: p.error.issues[0]?.message };
  if (!Number.isFinite(p.data.sellPrice)) return { error: "Enter the selling price as a number." };
  const d = p.data;
  const before = id ? await ctx.db.item.findUnique({ where: { id } }) : null;
  if (id && !before) return { error: "Item not found." };
  const custom = readCustomFields(await activeFields(ctx.db, "ITEM"), fd, before?.custom);
  if (custom.error) return { error: custom.error };
  if (await ctx.db.item.findFirst({ where: { sku: d.sku, ...(id ? { NOT: { id } } : {}) }, select: { id: true } })) return { error: `SKU ${d.sku} is already used.` };
  if (d.barcode && (await ctx.db.item.findFirst({ where: { barcode: d.barcode, ...(id ? { NOT: { id } } : {}) }, select: { id: true } }))) return { error: `Barcode ${d.barcode} is on another item.` };
  if (before && before.isSerialised !== d.isSerialised && (await ctx.db.stockLevel.count({ where: { itemId: before.id, qty: { not: 0 } } })))
    return { error: "Can't switch serial numbers on or off while the item has stock." };

  const data = { ...d, barcode: d.barcode || null, brand: d.brand || null, category: d.category || null, sellPrice: d.sellPrice.toFixed(2), custom: custom.values as object };
  const item = id ? await ctx.db.item.update({ where: { id }, data }) : await ctx.db.item.create({ data: { ...data, tenantId: ctx.tenant.id } });
  const priceChange = before && Number(before.sellPrice) !== d.sellPrice ? `, price ${before.sellPrice} → ${d.sellPrice.toFixed(2)}` : "";
  await audit(ctx.tenant.id, ctx.user.name, id ? "edited" : "created", "item", item.id, `${item.sku} ${item.name}${priceChange}`);
  revalidatePath("/app/inventory");
  if (!id) redirect(`/app/inventory/items/${item.id}`);
  return { ok: "Saved." };
}

export async function adjustItem(itemId: string, _prev: FormState | undefined, fd: FormData): Promise<FormState> {
  const ctx = await requirePermission("inventory.adjust");
  const branchId = str(fd, "branchId");
  const r = await stockWork(ctx, (tx) => {
    mustBranch(ctx, branchId);
    return adjustStock(tx, actor(ctx), { itemId, branchId, qty: Number(str(fd, "qty") || 0), serial: str(fd, "serial"), reason: str(fd, "reason") });
  });
  if ("error" in r) return r;
  await audit(ctx.tenant.id, ctx.user.name, "adjusted", "stock", itemId, `${str(fd, "serial") || str(fd, "qty")}: ${str(fd, "reason")}`);
  revalidatePath(`/app/inventory/items/${itemId}`);
  return { ok: `Done. Stock at that branch is now ${r.ok}.` };
}

// ---------------------------------------------------------------- suppliers

export async function saveSupplier(id: string | null, _prev: FormState | undefined, fd: FormData): Promise<FormState> {
  const ctx = await requirePermission("inventory.receive");
  const name = str(fd, "name");
  if (name.length < 2) return { error: "Enter the supplier's name." };
  const before = id ? await ctx.db.supplier.findUnique({ where: { id } }) : null;
  const custom = readCustomFields(await activeFields(ctx.db, "SUPPLIER"), fd, before?.custom);
  if (custom.error) return { error: custom.error };
  if (await ctx.db.supplier.findFirst({ where: { name: { equals: name, mode: "insensitive" }, ...(id ? { NOT: { id } } : {}) }, select: { id: true } })) return { error: "A supplier with this name exists." };
  const data = { name, phone: str(fd, "phone") || null, email: str(fd, "email") || null, address: str(fd, "address") || null, isActive: fd.get("isActive") !== "off", custom: custom.values as object };
  const s = id ? await ctx.db.supplier.update({ where: { id }, data }) : await ctx.db.supplier.create({ data: { ...data, tenantId: ctx.tenant.id } });
  await audit(ctx.tenant.id, ctx.user.name, id ? "edited" : "created", "supplier", s.id, s.name);
  revalidatePath("/app/inventory/suppliers");
  return { ok: "Saved." };
}

// ---------------------------------------------------------------- purchase orders

export async function createPurchaseOrder(_prev: FormState | undefined, fd: FormData): Promise<FormState> {
  const ctx = await requirePermission("inventory.receive");
  const lines = readLines(fd);
  if (!lines?.length) return { error: "Add at least one item." };
  if (lines.some((l) => l.qty <= 0 || !Number.isFinite(l.unitCost ?? NaN) || (l.unitCost ?? 0) < 0)) return { error: "Each line needs a quantity and a cost." };
  const supplierId = str(fd, "supplierId");
  const branchId = str(fd, "branchId");
  if (!supplierId || !branchId) return { error: "Pick the supplier and the branch to deliver to." };
  const items = await ctx.db.item.count({ where: { id: { in: lines.map((l) => l.itemId) } } });
  if (items !== new Set(lines.map((l) => l.itemId)).size) return { error: "An item was not found." };
  const po = await tenantTx(ctx.tenant.id, async (tx) => {
    const number = await nextDocNo(tx, ctx.tenant.id, "purchaseOrder");
    return tx.purchaseOrder.create({
      data: {
        tenantId: ctx.tenant.id,
        number,
        supplierId,
        branchId,
        status: fd.get("send") === "draft" ? "DRAFT" : "ORDERED",
        expectedOn: str(fd, "expectedOn") ? new Date(str(fd, "expectedOn")) : null,
        notes: str(fd, "notes") || null,
        createdBy: ctx.user.name,
        lines: { create: lines.map((l) => ({ tenantId: ctx.tenant.id, itemId: l.itemId, qtyOrdered: l.qty, unitCost: (l.unitCost ?? 0).toFixed(2) })) },
      },
    });
  });
  await audit(ctx.tenant.id, ctx.user.name, "created", "purchase order", po.id, po.number);
  redirect(`/app/inventory/purchases/${po.id}`);
}

export async function setPurchaseOrderStatus(id: string, status: "ORDERED" | "CANCELLED"): Promise<void> {
  const ctx = await requirePermission("inventory.receive");
  const po = await ctx.db.purchaseOrder.findUnique({ where: { id } });
  if (!po) return;
  const allowed = status === "ORDERED" ? po.status === "DRAFT" : po.status === "DRAFT" || po.status === "ORDERED";
  if (!allowed) return;
  await ctx.db.purchaseOrder.update({ where: { id }, data: { status } });
  await audit(ctx.tenant.id, ctx.user.name, status === "ORDERED" ? "sent" : "cancelled", "purchase order", id, po.number);
  revalidatePath(`/app/inventory/purchases/${id}`);
}

// ---------------------------------------------------------------- goods received

export async function receive(_prev: FormState | undefined, fd: FormData): Promise<FormState> {
  const ctx = await requirePermission("inventory.receive");
  const lines = readLines(fd);
  if (!lines?.length) return { error: "Add at least one item." };
  const branchId = str(fd, "branchId");
  const r = await stockWork(ctx, (tx) => {
    mustBranch(ctx, branchId);
    return receiveGoods(tx, actor(ctx), {
      supplierId: str(fd, "supplierId"),
      branchId,
      orderId: str(fd, "orderId") || null,
      supplierInvoice: str(fd, "supplierInvoice"),
      notes: str(fd, "notes"),
      lines: lines.map((l) => {
        if (!Number.isFinite(l.unitCost ?? NaN)) throw new StockError("Enter a cost on every line.");
        return { itemId: l.itemId, qty: l.qty, unitCost: Math.round((l.unitCost ?? 0) * 100), serials: l.serials };
      }),
    });
  });
  if ("error" in r) return r;
  await audit(ctx.tenant.id, ctx.user.name, "received", "goods", r.ok.id, `${r.ok.number}, ${fromKobo(Math.round(Number(r.ok.total) * 100))}`);
  revalidatePath("/app/inventory");
  redirect(`/app/inventory/receipts/${r.ok.id}`);
}

// ---------------------------------------------------------------- transfers

export async function createTransfer(_prev: FormState | undefined, fd: FormData): Promise<FormState> {
  const ctx = await requirePermission("inventory.transfer");
  const lines = readLines(fd);
  if (!lines?.length) return { error: "Add at least one item." };
  const fromBranchId = str(fd, "fromBranchId");
  const r = await stockWork(ctx, (tx) => {
    mustBranch(ctx, fromBranchId);
    return sendTransfer(tx, actor(ctx), { fromBranchId, toBranchId: str(fd, "toBranchId"), notes: str(fd, "notes"), lines });
  });
  if ("error" in r) return r;
  await audit(ctx.tenant.id, ctx.user.name, "sent", "transfer", r.ok.id, r.ok.number);
  redirect(`/app/inventory/transfers/${r.ok.id}`);
}

export async function completeTransfer(id: string, how: "receive" | "cancel"): Promise<FormState> {
  const ctx = await requirePermission("inventory.transfer");
  const t = await ctx.db.transfer.findUnique({ where: { id } });
  if (!t) return { error: "Transfer not found." };
  if (!ctx.inBranch(how === "receive" ? t.toBranchId : t.fromBranchId)) return { error: "You don't work at that branch." };
  const r = await stockWork(ctx, (tx) => finishTransfer(tx, actor(ctx), id, how));
  if ("error" in r) return r;
  await audit(ctx.tenant.id, ctx.user.name, how === "receive" ? "received" : "cancelled", "transfer", id, t.number);
  revalidatePath(`/app/inventory/transfers/${id}`);
  return { ok: how === "receive" ? "Received - the stock is now at this branch." : "Cancelled - the stock is back at the sending branch." };
}

// ---------------------------------------------------------------- stock counts

export async function newCount(_prev: FormState | undefined, fd: FormData): Promise<FormState> {
  const ctx = await requirePermission("inventory.adjust");
  const branchId = str(fd, "branchId");
  const r = await stockWork(ctx, (tx) => {
    mustBranch(ctx, branchId);
    return startCount(tx, actor(ctx), branchId, str(fd, "notes"));
  });
  if ("error" in r) return r;
  redirect(`/app/inventory/counts/${r.ok.id}`);
}

export async function saveCountLine(countId: string, _prev: FormState | undefined, fd: FormData): Promise<FormState> {
  const ctx = await requirePermission("inventory.adjust");
  const byName = await ctx.db.item.findUnique({ where: { id: str(fd, "itemId") || "-" } });
  if (!byName) return { error: "Pick the item - scan its barcode or type its name." };
  const serials = str(fd, "serials").split(/[\s,;]+/).filter(Boolean);
  const r = await stockWork(ctx, (tx) => recordCount(tx, actor(ctx), countId, byName.id, byName.isSerialised ? { serials } : { qty: Number(str(fd, "qty")) }));
  if ("error" in r) return r;
  revalidatePath(`/app/inventory/counts/${countId}`);
  return { ok: `${byName.name}: ${r.ok.countedQty} counted.` };
}

export async function finishCount(countId: string, how: "post" | "cancel"): Promise<FormState> {
  const ctx = await requirePermission("inventory.adjust");
  if (how === "cancel") {
    const c = await ctx.db.stockCount.updateMany({ where: { id: countId, status: "OPEN" }, data: { status: "CANCELLED" } });
    revalidatePath(`/app/inventory/counts/${countId}`);
    return c.count ? { ok: "Count cancelled. Stock not changed." } : { error: "This count is already closed." };
  }
  const r = await stockWork(ctx, (tx) => postCount(tx, actor(ctx), countId));
  if ("error" in r) return r;
  await audit(ctx.tenant.id, ctx.user.name, "posted", "stock count", countId, r.ok.number);
  revalidatePath(`/app/inventory/counts/${countId}`);
  return { ok: "Posted - stock now matches the count." };
}
