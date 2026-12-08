import { requirePermission } from "@/lib/session";
import { Card, PageHeader } from "@/components/ui";

export default async function AuditPage() {
  const ctx = await requirePermission("audit.view");
  const rows = await ctx.db.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 300 });
  const fmt = (d: Date) => d.toLocaleString("en-GB", { timeZone: ctx.settings.timezone, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return (
    <div>
      <PageHeader title="Audit log" description="Who changed what, and when - the latest 300 changes." />
      <div className="p-6">
        <Card>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3">When</th>
                <th className="px-4 py-3">Who</th>
                <th className="px-4 py-3">What</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap px-4 py-2.5 text-slate-500">{fmt(r.createdAt)}</td>
                  <td className="px-4 py-2.5">{r.actor}</td>
                  <td className="px-4 py-2.5">
                    {r.action} {r.entity}
                    {r.details && <span className="text-slate-500"> - {r.details}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </div>
  );
}
