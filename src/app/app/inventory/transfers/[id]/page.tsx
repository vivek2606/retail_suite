import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/session";
import { ActionForm } from "@/components/action-form";
import { PrintButton } from "@/components/print-button";
import { Badge, btnSecondary, Card, PageHeader } from "@/components/ui";
import { completeTransfer } from "../../actions";
import { dateTime, TRANSFER_STATUS } from "../../format";

export default async function TransferPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("inventory.transfer");
  const { id } = await params;
  const t = await ctx.db.transfer.findUnique({ where: { id }, include: { fromBranch: true, toBranch: true, lines: true } });
  if (!t) notFound();
  const items = new Map((await ctx.db.item.findMany({ where: { id: { in: t.lines.map((l) => l.itemId) } } })).map((i) => [i.id, i]));
  const tz = ctx.settings.timezone;
  return (
    <div>
      <PageHeader
        title={`Transfer ${t.number}`}
        description={`${t.fromBranch.name} → ${t.toBranch.name} · sent ${dateTime(t.sentAt, tz)} by ${t.sentBy}${t.receivedAt ? ` · ${t.status === "RECEIVED" ? "received" : "cancelled"} ${dateTime(t.receivedAt, tz)} by ${t.receivedBy}` : ""}`}
        action={<Badge tone={TRANSFER_STATUS[t.status].tone}>{TRANSFER_STATUS[t.status].label}</Badge>}
      />
      <div className="space-y-4 p-6">
        <div className="flex flex-wrap items-start gap-3 print:hidden">
          {t.status === "IN_TRANSIT" && ctx.inBranch(t.toBranchId) && <ActionForm action={completeTransfer.bind(null, t.id, "receive")} submit={`Received at ${t.toBranch.name}`} />}
          {t.status === "IN_TRANSIT" && ctx.inBranch(t.fromBranchId) && (
            <ActionForm action={completeTransfer.bind(null, t.id, "cancel")} submit="Cancel - goods back to sender" buttonClass={btnSecondary} confirm="Cancel this transfer? The stock goes back to the sending branch." />
          )}
          <PrintButton label="Print waybill" />
        </div>
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3">Item</th>
                <th className="px-4 py-3 text-right">Qty</th>
                <th className="px-4 py-3">Serial numbers</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {t.lines.map((l) => (
                <tr key={l.id} className="align-top">
                  <td className="px-4 py-2.5 font-medium">
                    {items.get(l.itemId)?.name} <span className="text-xs font-normal text-slate-500">{items.get(l.itemId)?.sku}</span>
                  </td>
                  <td className="px-4 py-2.5 text-right">{l.qty}</td>
                  <td className="px-4 py-2.5 font-mono text-xs">{l.serials.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        {t.notes && <p className="text-sm text-slate-600">Notes: {t.notes}</p>}
      </div>
    </div>
  );
}
