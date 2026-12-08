import Link from "next/link";
import { requirePermission } from "@/lib/session";
import { formatMoney, naira, toKobo } from "@/lib/money";
import { Badge, btnPrimary, Card, PageHeader } from "@/components/ui";

export default async function ItemsPage({ searchParams }: { searchParams: Promise<{ q?: string; category?: string; low?: string }> }) {
  const ctx = await requirePermission("inventory.view");
  const { q = "", category = "", low } = await searchParams;
  const branches = await ctx.db.branch.findMany({ where: { isActive: true }, orderBy: { code: "asc" } });
  const items = await ctx.db.item.findMany({
    where: {
      ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { sku: { contains: q, mode: "insensitive" } }, { barcode: q }, { brand: { contains: q, mode: "insensitive" } }] } : {}),
      ...(category ? { category } : {}),
    },
    include: { stock: true },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    take: 500,
  });
  const categories = (await ctx.db.item.findMany({ where: { category: { not: null } }, distinct: ["category"], select: { category: true }, orderBy: { category: "asc" } })).map((c) => c.category!);
  const showCost = ctx.can("inventory.viewCost");
  const rows = items
    .map((i) => ({ ...i, total: i.stock.reduce((s, l) => s + l.qty, 0) }))
    .filter((i) => !low || (i.isActive && i.total <= i.reorderLevel));
  const stockValue = rows.reduce((s, i) => s + Math.max(0, i.total) * toKobo(i.avgCost), 0);

  return (
    <div>
      <PageHeader
        title="Items and stock"
        description={`${rows.length} item${rows.length === 1 ? "" : "s"}${showCost ? ` · stock value at cost ${naira(stockValue)}` : ""}`}
        action={
          ctx.can("inventory.items") && (
            <Link href="/app/inventory/items/new" className={btnPrimary}>
              Add item
            </Link>
          )
        }
      />
      <div className="space-y-4 p-6">
        <form className="flex flex-wrap items-center gap-2">
          <input name="q" defaultValue={q} placeholder="Search name, SKU, brand or scan a barcode" className="w-full max-w-sm rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
          <select name="category" defaultValue={category} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="low" defaultChecked={!!low} /> Low stock only
          </label>
          <button className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm">Search</button>
        </form>
        <Card className="overflow-x-auto">
          {rows.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">{q || category || low ? "Nothing matches." : "No items yet. Add your first item, then receive stock against it."}</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Item</th>
                  <th className="px-4 py-3 text-right">Price</th>
                  {showCost && <th className="px-4 py-3 text-right">Avg cost</th>}
                  {branches.map((b) => (
                    <th key={b.id} className="px-3 py-3 text-right" title={b.name}>
                      {b.code}
                    </th>
                  ))}
                  <th className="px-4 py-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((i) => (
                  <tr key={i.id} className={i.isActive ? "" : "opacity-50"}>
                    <td className="px-4 py-2.5">
                      <Link href={`/app/inventory/items/${i.id}`} className="font-medium text-slate-900 hover:text-indigo-600">
                        {i.name}
                      </Link>
                      <div className="text-xs text-slate-500">
                        {i.sku}
                        {i.brand && ` · ${i.brand}`}
                        {i.category && ` · ${i.category}`}
                        {i.isSerialised && <span className="ml-1.5 text-indigo-600">Serial nos.</span>}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatMoney(i.sellPrice)}</td>
                    {showCost && <td className="px-4 py-2.5 text-right tabular-nums text-slate-600">{formatMoney(i.avgCost)}</td>}
                    {branches.map((b) => {
                      const q = i.stock.find((s) => s.branchId === b.id)?.qty ?? 0;
                      return (
                        <td key={b.id} className={`px-3 py-2.5 text-right tabular-nums ${q < 0 ? "text-rose-600" : q === 0 ? "text-slate-300" : ""}`}>
                          {q}
                        </td>
                      );
                    })}
                    <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                      {i.isActive && i.total <= i.reorderLevel ? <Badge tone="amber">{i.total} low</Badge> : i.total}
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
