import Link from "next/link";
import { branchFilter, requirePermission } from "@/lib/session";
import { formatMoney, naira, toKobo } from "@/lib/money";
import { Badge, Card, PageHeader } from "@/components/ui";
import { dateTime } from "@/app/app/inventory/format";

export default async function SessionsPage() {
  const ctx = await requirePermission("pos.viewSales");
  const sessions = await ctx.db.tillSession.findMany({
    where: { till: { branch: branchFilter(ctx) } },
    include: { till: { include: { branch: true } }, _count: { select: { sales: true } } },
    orderBy: { openedAt: "desc" },
    take: 200,
  });
  const tz = ctx.settings.timezone;
  return (
    <div>
      <PageHeader title="Till reports" description="Each opening of a till, from the float to the day-end count." />
      <div className="p-6">
        <Card className="overflow-x-auto">
          {sessions.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">No tills opened yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Till</th>
                  <th className="px-4 py-3">Opened</th>
                  <th className="px-4 py-3">Closed</th>
                  <th className="px-4 py-3 text-right">Receipts</th>
                  <th className="px-4 py-3 text-right">Cash expected</th>
                  <th className="px-4 py-3 text-right">Short / over</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sessions.map((s) => {
                  const variance = s.countedCash && s.expectedCash ? toKobo(s.countedCash) - toKobo(s.expectedCash) : null;
                  return (
                    <tr key={s.id}>
                      <td className="px-4 py-2.5">
                        <Link href={`/app/pos/sessions/${s.id}`} className="font-medium text-indigo-600">
                          {s.till.branch.code} · {s.till.name}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {dateTime(s.openedAt, tz)} · {s.openedByName}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{s.closedAt ? `${dateTime(s.closedAt, tz)} · ${s.closedByName}` : <Badge tone="green">Open</Badge>}</td>
                      <td className="px-4 py-2.5 text-right">{s._count.sales}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{s.expectedCash ? formatMoney(s.expectedCash) : ""}</td>
                      <td className={`px-4 py-2.5 text-right font-medium tabular-nums ${variance && variance < 0 ? "text-rose-600" : variance ? "text-emerald-700" : ""}`}>
                        {variance === null ? "" : variance === 0 ? "Balanced" : `${variance < 0 ? "Short" : "Over"} ${naira(Math.abs(variance))}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </div>
  );
}
