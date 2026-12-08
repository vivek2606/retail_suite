import { activeFields } from "@/lib/custom-fields";
import { toKobo } from "@/lib/money";
import { PERMISSIONS } from "@/lib/permissions";
import { tillApi, tillFor } from "@/lib/pos/api";

// Everything a till needs to sell with no connection: prices, stock and
// serials at its branch, settings, approvers' PINs, the open session.
export async function GET(req: Request) {
  // Shape: Catalogue in src/lib/pos/catalogue.ts.
  return tillApi(async (ctx) => {
    const till = await tillFor(ctx, new URL(req.url).searchParams.get("tillId") ?? "");
    const [items, levels, units, pins, saleFields, open] = await Promise.all([
      ctx.db.item.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
      ctx.db.stockLevel.findMany({ where: { branchId: till.branchId } }),
      ctx.db.serialUnit.findMany({ where: { branchId: till.branchId, status: "IN_STOCK" }, select: { itemId: true, serial: true } }),
      ctx.db.approvalPin.findMany(),
      activeFields(ctx.db, "SALE"),
      ctx.db.tillSession.findFirst({ where: { tillId: till.id, status: "OPEN" }, orderBy: { openedAt: "desc" } }),
    ]);
    // Approvers: active users whose role holds pos.approveDiscount (owners do) and who set a PIN.
    const users = await ctx.db.user.findMany({ where: { id: { in: pins.map((p) => p.userId) }, isActive: true }, include: { role: true } });
    const approveKnown = PERMISSIONS.some((p) => p.key === "pos.approveDiscount");
    const approvers = users
      .filter((u) => (u.role.isOwner && approveKnown) || u.role.permissions.includes("pos.approveDiscount"))
      .map((u) => {
        const p = pins.find((x) => x.userId === u.id)!;
        return { id: u.id, name: u.name, salt: p.salt, hash: p.hash };
      });
    const stock = new Map(levels.map((l) => [l.itemId, l.qty]));
    const serials: Record<string, string[]> = {};
    for (const u of units) (serials[u.itemId] ??= []).push(u.serial);
    return {
      generatedAt: new Date().toISOString(),
      till: { id: till.id, code: till.code, name: till.name, branchId: till.branchId, branchName: till.branch.name, branchAddress: till.branch.address, branchPhone: till.branch.phone, deviceId: till.deviceId },
      business: { name: ctx.tenant.name, appName: ctx.tenant.appName, color: ctx.tenant.primaryColor, logoUrl: ctx.tenant.logoUrl },
      settings: {
        vatRatePct: ctx.settings.vatRatePct,
        pricesIncludeVat: ctx.settings.pricesIncludeVat,
        maxDiscountPct: ctx.settings.maxDiscountPctWithoutApproval,
        receiptFooter: ctx.settings.receiptFooter,
        timezone: ctx.settings.timezone,
      },
      items: items.map((i) => ({
        id: i.id,
        sku: i.sku,
        barcode: i.barcode,
        name: i.name,
        brand: i.brand,
        category: i.category,
        price: toKobo(i.sellPrice),
        vatExempt: i.vatExempt,
        isSerialised: i.isSerialised,
        warrantyMonths: i.warrantyMonths,
        stock: stock.get(i.id) ?? 0,
      })),
      serials,
      approvers,
      saleFields: saleFields.map((f) => ({ key: f.key, label: f.label, type: f.type, options: f.options, required: f.required })),
      openSession: open ? { id: open.id, openedAt: open.openedAt, openingFloat: toKobo(open.openingFloat), openedByName: open.openedByName } : null,
    };
  });
}
