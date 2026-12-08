import Link from "next/link";
import { branchFilter, requirePermission } from "@/lib/session";
import { formatMoney, naira, toKobo } from "@/lib/money";
import { Badge, Card, PageHeader } from "@/components/ui";
import { dateTime } from "@/app/app/inventory/format";

// Lagos is UTC+1 all year; dates typed here are the client's local days.
const dayStart = (d: string, tz: string) => new Date(new Date(`${d}T00:00:00Z`).getTime() - tzOffsetMs(tz));
const tzOffsetMs = (tz: string) => {
  const now = new Date();
  const local = new Date(now.toLocaleString("en-US", { timeZone: tz }));
  const utc = new Date(now.toLocaleString("en-US", { timeZone: "UTC" }));
  return local.getTime() - utc.getTime();
};
const todayIn = (tz: string) => new Date().toLocaleDateString("en-CA", { timeZone: tz });

export default async function SalesPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; branch?: string; q?: string; flagged?: string }> }) {
  const ctx = await requirePermission("pos.viewSales");
  const sp = await searchParams;
  const tz = ctx.settings.timezone;
  const from = sp.from || todayIn(tz);
  const to = sp.to || from;
  const branches = await ctx.db.branch.findMany({ where: { isActive: true, isWarehouse: false, ...branchFilter(ctx) }, orderBy: { code: "asc" } });
  const branchIds = sp.branch ? [sp.branch].filter((b) => branches.some((x) => x.id === b)) : branches.map((b) => b.id);
  const q = (sp.q ?? "").trim();
  const sales = await ctx.db.sale.findMany({
    where: {
      branchId: { in: branchIds },
      ...(q
        ? { OR: [{ receiptNo: { contains: q.toUpperCase() } }, { customerPhone: { contains: q } }, { customerName: { contains: q, mode: "insensitive" } }, { lines: { some: { serial: q.toUpperCase() } } }] }
        : { soldAt: { gte: dayStart(from, tz), lt: new Date(dayStart(to, tz).getTime() + 86400000) } }),
      ...(sp.flagged ? { NOT: { flags: { isEmpty: true } } } : {}),
    },
    include: { branch: true, payments: true },
    orderBy: { soldAt: "desc" },
    take: 500,
  });
  const net = sales.reduce((s, x) => s + (x.kind === "SALE" ? 1 : -1) * toKobo(x.total), 0);
  const cost = sales.reduce((s, x) => s + (x.kind === "SALE" ? 1 : -1) * toKobo(x.costTotal), 0);
  const showCost = ctx.can("inventory.viewCost");
  return (
    <div>
      <PageHeader
        title="Sales & receipts"
        description={`${sales.filter((s) => s.kind === "SALE").length} sales, ${sales.filter((s) => s.kind === "RETURN").length} refunds · net ${naira(net)}${showCost ? ` · gross profit ${naira(net - cost)}` : ""}`}
      />
      <div className="space-y-4 p-6">
        <form className="flex flex-wrap items-end gap-2">
          <label className="text-sm">
            From
            <input type="date" name="from" defaultValue={from} className="block rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
          </label>
          <label className="text-sm">
            To
            <input type="date" name="to" defaultValue={to} className="block rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
          </label>
          <select name="branch" defaultValue={sp.branch ?? ""} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            <option value="">All my branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <input name="q" defaultValue={q} placeholder="Receipt no., customer, phone or serial" className="w-64 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input type="checkbox" name="flagged" defaultChecked={!!sp.flagged} /> Needs checking
          </label>
          <button className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm">Show</button>
        </form>
        <Card className="overflow-x-auto">
          {sales.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">No sales for this choice.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Receipt</th>
                  <th className="px-4 py-3">When</th>
                  <th className="px-4 py-3">Branch · cashier</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Paid by</th>
                  <th className="px-4 py-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sales.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2.5">
                      <Link href={`/app/pos/sales/${s.id}`} className="font-mono font-medium text-indigo-600">
                        {s.receiptNo}
                      </Link>
                      <div className="mt-0.5 flex gap-1">
                        {s.kind === "RETURN" && <Badge tone="rose">Refund</Badge>}
                        {s.flags.length > 0 && <Badge tone="amber">Check</Badge>}
                        {toKobo(s.discountTotal) > 0 && <Badge>Discount</Badge>}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-slate-500">{dateTime(s.soldAt, tz)}</td>
                    <td className="px-4 py-2.5">
                      {s.branch.code} · {s.cashierName}
                    </td>
                    <td className="px-4 py-2.5">
                      {s.customerName}
                      {s.customerPhone && <div className="text-xs text-slate-500">{s.customerPhone}</div>}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{[...new Set(s.payments.map((p) => p.method.toLowerCase()))].join(", ")}</td>
                    <td className={`px-4 py-2.5 text-right font-medium tabular-nums ${s.kind === "RETURN" ? "text-rose-600" : ""}`}>
                      {s.kind === "RETURN" && "-"}
                      {formatMoney(s.total)}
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
