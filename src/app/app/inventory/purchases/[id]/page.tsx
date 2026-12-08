import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/session";
import { formatMoney, naira, toKobo } from "@/lib/money";
import { Badge, btnPrimary, btnSecondary, Card, PageHeader } from "@/components/ui";
import { setPurchaseOrderStatus } from "../../actions";
import { dateOnly, PO_STATUS } from "../../format";
import { PrintButton } from "@/components/print-button";

export default async function PurchaseOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("inventory.receive");
  const { id } = await params;
  const po = await ctx.db.purchaseOrder.findUnique({ where: { id }, include: { supplier: true, branch: true, lines: true, receipts: true } });
  if (!po) notFound();
  const items = new Map((await ctx.db.item.findMany({ where: { id: { in: po.lines.map((l) => l.itemId) } } })).map((i) => [i.id, i]));
  const open = po.status === "ORDERED" || po.status === "PARTLY_RECEIVED";
  return (
    <div>
      <PageHeader
        title={`Purchase order ${po.number}`}
        description={`${po.supplier.name} · deliver to ${po.branch.name} · by ${po.createdBy} on ${dateOnly(po.createdAt, ctx.settings.timezone)}${po.expectedOn ? ` · expected ${dateOnly(po.expectedOn, ctx.settings.timezone)}` : ""}`}
        action={<Badge tone={PO_STATUS[po.status].tone}>{PO_STATUS[po.status].label}</Badge>}
      />
      <div className="space-y-4 p-6">
        <div className="flex flex-wrap gap-2 print:hidden">
          {open && (
            <Link href={`/app/inventory/receipts/new?po=${po.id}`} className={btnPrimary}>
              Receive goods for this order
            </Link>
          )}
          {po.status === "DRAFT" && (
            <form action={setPurchaseOrderStatus.bind(null, po.id, "ORDERED")}>
              <button className={btnPrimary}>Mark as ordered</button>
            </form>
          )}
          {(po.status === "DRAFT" || po.status === "ORDERED") && (
            <form action={setPurchaseOrderStatus.bind(null, po.id, "CANCELLED")}>
              <button className={btnSecondary}>Cancel order</button>
            </form>
          )}
          <PrintButton />
        </div>
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3">Item</th>
                <th className="px-4 py-3 text-right">Ordered</th>
                <th className="px-4 py-3 text-right">Received</th>
                <th className="px-4 py-3 text-right">Unit cost</th>
                <th className="px-4 py-3 text-right">Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {po.lines.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2.5">
                    {items.get(l.itemId)?.name} <span className="text-xs text-slate-500">{items.get(l.itemId)?.sku}</span>
                  </td>
                  <td className="px-4 py-2.5 text-right">{l.qtyOrdered}</td>
                  <td className={`px-4 py-2.5 text-right ${l.qtyReceived >= l.qtyOrdered ? "text-emerald-700" : ""}`}>{l.qtyReceived}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatMoney(l.unitCost)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{naira(l.qtyOrdered * toKobo(l.unitCost))}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 font-semibold">
                <td className="px-4 py-3" colSpan={4}>
                  Total
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{naira(po.lines.reduce((s, l) => s + l.qtyOrdered * toKobo(l.unitCost), 0))}</td>
              </tr>
            </tfoot>
          </table>
        </Card>
        {po.notes && <p className="text-sm text-slate-600">Notes: {po.notes}</p>}
        {po.receipts.length > 0 && (
          <p className="text-sm">
            Deliveries:{" "}
            {po.receipts.map((r) => (
              <Link key={r.id} href={`/app/inventory/receipts/${r.id}`} className="mr-3 text-indigo-600">
                {r.number}
              </Link>
            ))}
          </p>
        )}
      </div>
    </div>
  );
}
