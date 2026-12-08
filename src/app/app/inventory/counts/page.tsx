import Link from "next/link";
import { branchFilter, requirePermission } from "@/lib/session";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Field, inputCls, PageHeader } from "@/components/ui";
import { newCount } from "../actions";
import { COUNT_STATUS, dateTime } from "../format";

export default async function CountsPage() {
  const ctx = await requirePermission("inventory.adjust");
  const [counts, branches] = await Promise.all([
    ctx.db.stockCount.findMany({ orderBy: { startedAt: "desc" }, include: { branch: true, _count: { select: { lines: true } } }, take: 100 }),
    ctx.db.branch.findMany({ where: { isActive: true, ...branchFilter(ctx) }, orderBy: { code: "asc" } }),
  ]);
  return (
    <div>
      <PageHeader title="Stock counts" description="Count what's on the shelves (a phone's browser works well for this), then post the count to correct the stock." />
      <div className="space-y-6 p-6">
        <Card className="p-5">
          <ActionForm action={newCount} submit="Start a count" className="grid gap-3 sm:grid-cols-3 sm:items-end">
            <Field label="Branch">
              <select name="branchId" className={inputCls}>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Notes">
              <input name="notes" placeholder="e.g. Month-end count, phones shelf" className={inputCls} />
            </Field>
          </ActionForm>
        </Card>
        <Card className="divide-y divide-slate-100">
          {counts.length === 0 && <p className="p-5 text-sm text-slate-500">No counts yet.</p>}
          {counts.map((c) => (
            <Link key={c.id} href={`/app/inventory/counts/${c.id}`} className="flex flex-wrap items-center justify-between gap-2 p-4 hover:bg-slate-50">
              <span>
                <span className="font-medium text-indigo-600">{c.number}</span> · {c.branch.name} · {c._count.lines} items
                <span className="block text-xs text-slate-500">
                  {dateTime(c.startedAt, ctx.settings.timezone)} by {c.startedBy}
                  {c.notes && ` · ${c.notes}`}
                </span>
              </span>
              <Badge tone={COUNT_STATUS[c.status].tone}>{COUNT_STATUS[c.status].label}</Badge>
            </Link>
          ))}
        </Card>
      </div>
    </div>
  );
}
