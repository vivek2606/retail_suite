import Link from "next/link";
import { requirePermission } from "@/lib/session";
import { Badge, btnPrimary, Card, PageHeader } from "@/components/ui";
import { dateTime, TRANSFER_STATUS } from "../format";

export default async function TransfersPage() {
  const ctx = await requirePermission("inventory.transfer");
  const transfers = await ctx.db.transfer.findMany({ orderBy: { sentAt: "desc" }, include: { fromBranch: true, toBranch: true, lines: true }, take: 200 });
  return (
    <div>
      <PageHeader
        title="Transfers"
        description="Stock moving between branches. It leaves one branch when sent and arrives when the other branch receives it."
        action={
          <Link href="/app/inventory/transfers/new" className={btnPrimary}>
            New transfer
          </Link>
        }
      />
      <div className="p-6">
        <Card className="overflow-x-auto">
          {transfers.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">No transfers yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Number</th>
                  <th className="px-4 py-3">From → to</th>
                  <th className="px-4 py-3 text-right">Units</th>
                  <th className="px-4 py-3">Sent</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transfers.map((t) => (
                  <tr key={t.id}>
                    <td className="px-4 py-2.5">
                      <Link href={`/app/inventory/transfers/${t.id}`} className="font-medium text-indigo-600">
                        {t.number}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5">
                      {t.fromBranch.name} → {t.toBranch.name}
                    </td>
                    <td className="px-4 py-2.5 text-right">{t.lines.reduce((s, l) => s + l.qty, 0)}</td>
                    <td className="px-4 py-2.5 text-slate-500">
                      {dateTime(t.sentAt, ctx.settings.timezone)} · {t.sentBy}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge tone={TRANSFER_STATUS[t.status].tone}>{TRANSFER_STATUS[t.status].label}</Badge>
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
