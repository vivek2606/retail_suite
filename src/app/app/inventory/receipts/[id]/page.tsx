import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/session";
import { formatMoney, naira, toKobo } from "@/lib/money";
import { btnSecondary, Card, PageHeader } from "@/components/ui";
import { dateTime } from "../../format";
import { PrintButton } from "@/components/print-button";

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("inventory.receive");
  const { id } = await params;
  const r = await ctx.db.goodsReceipt.findUnique({ where: { id }, include: { supplier: true, branch: true, order: true, lines: true } });
  if (!r) notFound();
  const items = new Map((await ctx.db.item.findMany({ where: { id: { in: r.lines.map((l) => l.itemId) } } })).map((i) => [i.id, i]));
  const showCost = ctx.can("inventory.viewCost");
  return (
    <div>
      <PageHeader
        title={`Goods received ${r.number}`}
        description={`${r.supplier.name} → ${r.branch.name} · ${dateTime(r.createdAt, ctx.settings.timezone)} by ${r.receivedBy}${r.supplierInvoice ? ` · supplier invoice ${r.supplierInvoice}` : ""}`}
        action={
          <span className="flex gap-2 print:hidden">
            {r.order && (
              <Link href={`/app/inventory/purchases/${r.order.id}`} className={btnSecondary}>
                {r.order.number}
              </Link>
            )}
            <PrintButton />
          </span>
        }
      />
      <div className="p-6">
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3">Item</th>
                <th className="px-4 py-3 text-right">Qty</th>
                {showCost && <th className="px-4 py-3 text-right">Unit cost</th>}
                <th className="px-4 py-3">Serial numbers</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {r.lines.map((l) => (
                <tr key={l.id} className="align-top">
                  <td className="px-4 py-2.5">
                    <Link href={`/app/inventory/items/${l.itemId}`} className="font-medium hover:text-indigo-600">
                      {items.get(l.itemId)?.name}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5 text-right">{l.qty}</td>
                  {showCost && <td className="px-4 py-2.5 text-right tabular-nums">{formatMoney(l.unitCost)}</td>}
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{l.serials.join(", ")}</td>
                </tr>
              ))}
            </tbody>
            {showCost && (
              <tfoot>
                <tr className="border-t border-slate-200 font-semibold">
                  <td className="px-4 py-3" colSpan={2}>
                    Total
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{naira(toKobo(r.total))}</td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </Card>
        {r.notes && <p className="mt-3 text-sm text-slate-600">Notes: {r.notes}</p>}
      </div>
    </div>
  );
}
