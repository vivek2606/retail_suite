import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/session";
import { ActionForm } from "@/components/action-form";
import { Badge, btnSecondary, Card, PageHeader } from "@/components/ui";
import { finishCount, saveCountLine } from "../../actions";
import { COUNT_STATUS, dateTime } from "../../format";
import { pickItems } from "../../pick-items";
import { CountEntry } from "./count-entry";

export default async function CountPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("inventory.adjust");
  const { id } = await params;
  const count = await ctx.db.stockCount.findUnique({ where: { id }, include: { branch: true, lines: true } });
  if (!count) notFound();
  const open = count.status === "OPEN";
  const [items, levels, units] = await Promise.all([
    pickItems(ctx.db, false),
    ctx.db.stockLevel.findMany({ where: { branchId: count.branchId, itemId: { in: count.lines.map((l) => l.itemId) } } }),
    ctx.db.serialUnit.findMany({ where: { branchId: count.branchId, status: "IN_STOCK", itemId: { in: count.lines.map((l) => l.itemId) } }, select: { itemId: true, serial: true } }),
  ]);
  const byId = new Map(items.map((i) => [i.id, i]));
  return (
    <div>
      <PageHeader
        title={`Stock count ${count.number}`}
        description={`${count.branch.name} · started ${dateTime(count.startedAt, ctx.settings.timezone)} by ${count.startedBy}${count.postedAt ? ` · posted ${dateTime(count.postedAt, ctx.settings.timezone)} by ${count.postedBy}` : ""}`}
        action={<Badge tone={COUNT_STATUS[count.status].tone}>{COUNT_STATUS[count.status].label}</Badge>}
      />
      <div className="space-y-6 p-6">
        {open && (
          <Card className="p-5">
            <CountEntry items={items} action={saveCountLine.bind(null, count.id)} />
          </Card>
        )}
        <Card className="overflow-x-auto">
          {count.lines.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">Nothing counted yet. Items you don&apos;t count are left as they are.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Item</th>
                  <th className="px-4 py-3 text-right">{open ? "On record now" : "On record"}</th>
                  <th className="px-4 py-3 text-right">Counted</th>
                  <th className="px-4 py-3 text-right">Difference</th>
                  <th className="px-4 py-3">Serials not found / extra</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {count.lines.map((l) => {
                  const expected = open ? (levels.find((x) => x.itemId === l.itemId)?.qty ?? 0) : l.expectedQty;
                  const diff = (l.countedQty ?? 0) - expected;
                  const onShelf = new Set(l.countedSerials);
                  const recorded = units.filter((u) => u.itemId === l.itemId).map((u) => u.serial);
                  const missing = open ? recorded.filter((s) => !onShelf.has(s)) : [];
                  const extra = open ? l.countedSerials.filter((s) => !recorded.includes(s)) : [];
                  return (
                    <tr key={l.id} className="align-top">
                      <td className="px-4 py-2.5 font-medium">{byId.get(l.itemId)?.name}</td>
                      <td className="px-4 py-2.5 text-right">{expected}</td>
                      <td className="px-4 py-2.5 text-right">{l.countedQty}</td>
                      <td className={`px-4 py-2.5 text-right font-medium ${diff < 0 ? "text-rose-600" : diff > 0 ? "text-emerald-700" : "text-slate-400"}`}>{diff > 0 ? `+${diff}` : diff}</td>
                      <td className="px-4 py-2.5 font-mono text-xs">
                        {missing.length > 0 && <div className="text-rose-600">Not found: {missing.join(", ")}</div>}
                        {extra.length > 0 && <div className="text-amber-700">Not on record here: {extra.join(", ")}</div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
        {open && (
          <div className="flex flex-wrap items-start gap-3">
            <ActionForm action={finishCount.bind(null, count.id, "post")} submit="Post count - correct the stock" confirm="Post this count? Stock of the counted items will be set to what was counted; serials not found are written off." />
            <ActionForm action={finishCount.bind(null, count.id, "cancel")} submit="Cancel count" buttonClass={btnSecondary} />
          </div>
        )}
      </div>
    </div>
  );
}
