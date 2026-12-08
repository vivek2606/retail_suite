import Link from "next/link";
import { requirePermission } from "@/lib/session";
import { formatMoney } from "@/lib/money";
import { btnPrimary, Card, PageHeader } from "@/components/ui";
import { dateTime } from "../format";

export default async function ReceiptsPage() {
  const ctx = await requirePermission("inventory.receive");
  const receipts = await ctx.db.goodsReceipt.findMany({ orderBy: { createdAt: "desc" }, include: { supplier: true, branch: true, order: true, _count: { select: { lines: true } } }, take: 200 });
  const showCost = ctx.can("inventory.viewCost");
  return (
    <div>
      <PageHeader
        title="Goods received"
        description="Stock arriving from suppliers, with the serial number of every unit."
        action={
          <Link href="/app/inventory/receipts/new" className={btnPrimary}>
            Receive goods
          </Link>
        }
      />
      <div className="p-6">
        <Card className="overflow-x-auto">
          {receipts.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">Nothing received yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Number</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Received</th>
                  {showCost && <th className="px-4 py-3 text-right">Value</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {receipts.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5">
                      <Link href={`/app/inventory/receipts/${r.id}`} className="font-medium text-indigo-600">
                        {r.number}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5">
                      {r.supplier.name}
                      {r.supplierInvoice && <span className="text-xs text-slate-500"> · inv. {r.supplierInvoice}</span>}
                    </td>
                    <td className="px-4 py-2.5">{r.branch.name}</td>
                    <td className="px-4 py-2.5">{r.order?.number}</td>
                    <td className="px-4 py-2.5 text-slate-500">
                      {dateTime(r.createdAt, ctx.settings.timezone)} · {r.receivedBy}
                    </td>
                    {showCost && <td className="px-4 py-2.5 text-right tabular-nums">{formatMoney(r.total)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </div>
  );
}
