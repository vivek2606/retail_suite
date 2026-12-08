import { requirePermission } from "@/lib/session";
import { naira, toKobo } from "@/lib/money";
import { Card, inputCls, PageHeader } from "@/components/ui";
import Link from "next/link";
import { dateOnly } from "@/app/app/inventory/format";

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const ctx = await requirePermission("pos.viewSales");
  const q = ((await searchParams).q ?? "").trim();
  const customers = await ctx.db.customer.findMany({
    where: q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }] } : {},
    include: { sales: { select: { kind: true, total: true, soldAt: true } } },
    orderBy: { updatedAt: "desc" },
    take: 300,
  });
  return (
    <div>
      <PageHeader title="Customers" description="Taken at the till (name and phone), for warranties and repeat business." />
      <div className="space-y-4 p-6">
        <form>
          <input name="q" defaultValue={q} placeholder="Name or phone" className={`${inputCls} max-w-sm`} />
        </form>
        <Card className="overflow-x-auto">
          {customers.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">No customers yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3 text-right">Purchases</th>
                  <th className="px-4 py-3 text-right">Spent</th>
                  <th className="px-4 py-3">Last visit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customers.map((c) => {
                  const spent = c.sales.reduce((s, x) => s + (x.kind === "SALE" ? 1 : -1) * toKobo(x.total), 0);
                  const last = c.sales.map((x) => x.soldAt).sort((a, b) => b.getTime() - a.getTime())[0];
                  return (
                    <tr key={c.id}>
                      <td className="px-4 py-2.5 font-medium">{c.name}</td>
                      <td className="px-4 py-2.5">
                        <Link href={`/app/pos/sales?q=${encodeURIComponent(c.phone ?? "")}`} className="text-indigo-600">
                          {c.phone}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 text-right">{c.sales.filter((x) => x.kind === "SALE").length}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{naira(spent)}</td>
                      <td className="px-4 py-2.5 text-slate-500">{last && dateOnly(last, ctx.settings.timezone)}</td>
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
