import { toKobo } from "@/lib/money";
import { tillApi, tillFor } from "@/lib/pos/api";
import { TillError } from "@/lib/pos/server";

// Find a sale to take a return against: by serial / IMEI or receipt number.
export async function GET(req: Request) {
  return tillApi(async (ctx) => {
    const url = new URL(req.url);
    await tillFor(ctx, url.searchParams.get("tillId") ?? "", "pos.return");
    const q = (url.searchParams.get("q") ?? "").trim().toUpperCase();
    if (q.length < 3) throw new TillError("Enter a serial number or receipt number.");
    let sale = await ctx.db.sale.findFirst({ where: { receiptNo: q, kind: "SALE" }, include: { lines: true, payments: true } });
    if (!sale) {
      const line = await ctx.db.saleLine.findFirst({ where: { serial: q, sale: { kind: "SALE" } }, orderBy: { sale: { soldAt: "desc" } } });
      if (line) sale = await ctx.db.sale.findUnique({ where: { id: line.saleId }, include: { lines: true, payments: true } });
    }
    if (!sale) throw new TillError(`No sale found for ${q}.`, 404);
    return {
      sale: {
        id: sale.id,
        receiptNo: sale.receiptNo,
        soldAt: sale.soldAt,
        customerName: sale.customerName,
        customerPhone: sale.customerPhone,
        total: toKobo(sale.total),
        payments: sale.payments.map((p) => ({ method: p.method, amount: toKobo(p.amount) })),
        lines: sale.lines.map((l) => ({
          id: l.id,
          itemId: l.itemId,
          name: l.name,
          serial: l.serial,
          qty: l.qty,
          returnable: l.qty - l.returnedQty,
          lineTotal: toKobo(l.lineTotal),
          vatAmount: toKobo(l.vatAmount),
          matched: !!l.serial && l.serial === q,
        })),
      },
    };
  });
}
