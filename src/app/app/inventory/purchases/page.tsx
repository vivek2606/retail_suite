import Link from "next/link";
import { requirePermission } from "@/lib/session";
import { naira, toKobo } from "@/lib/money";
import { Badge, btnPrimary, Card, PageHeader } from "@/components/ui";
import { dateOnly, PO_STATUS } from "../format";


export default async function PurchasesPage() {
  const ctx = await requirePermission("inventory.receive");
  const orders = await ctx.db.purchaseOrder.findMany({ orderBy: { createdAt: "desc" }, include: { supplier: true, branch: true, lines: true }, take: 200 });
  return (
    <div>
      <PageHeader
        title="Purchase orders"
        description="What you've ordered from suppliers. Receive the goods against the order when they arrive."
        action={
          <Link href="/app/inventory/purchases/new" className={btnPrimary}>
            New purchase order
          </Link>
        }
      />
      <div className="p-6">
        <Card className="overflow-x-auto">
          {orders.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">No purchase orders yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Number</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3">Deliver to</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Value</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-2.5">
                      <Link href={`/app/inventory/purchases/${o.id}`} className="font-medium text-indigo-600">
                        {o.number}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5">{o.supplier.name}</td>
                    <td className="px-4 py-2.5">{o.branch.name}</td>
                    <td className="px-4 py-2.5 text-slate-500">{dateOnly(o.createdAt, ctx.settings.timezone)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{naira(o.lines.reduce((s, l) => s + l.qtyOrdered * toKobo(l.unitCost), 0))}</td>
                    <td className="px-4 py-2.5">
                      <Badge tone={PO_STATUS[o.status].tone}>{PO_STATUS[o.status].label}</Badge>
                    </td>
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
