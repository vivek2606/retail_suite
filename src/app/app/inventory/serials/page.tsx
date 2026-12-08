import Link from "next/link";
import { requirePermission } from "@/lib/session";
import { formatMoney } from "@/lib/money";
import { Badge, Card, inputCls, PageHeader } from "@/components/ui";
import { dateOnly, dateTime, SERIAL_STATUS, warrantyBadge } from "../format";

// Look up any unit by serial / IMEI: where it is, who bought it, warranty.
export default async function SerialsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const ctx = await requirePermission("inventory.view");
  const q = ((await searchParams).q ?? "").trim().toUpperCase();
  const units = q ? await ctx.db.serialUnit.findMany({ where: { serial: { contains: q } }, include: { item: true, branch: true }, take: 20 }) : [];
  const moves = q ? await ctx.db.stockMove.findMany({ where: { serial: { in: units.map((u) => u.serial) } }, orderBy: { createdAt: "asc" } }) : [];
  const saleLines = units.length ? await ctx.db.saleLine.findMany({ where: { serial: { in: units.map((u) => u.serial) } }, include: { sale: true }, orderBy: { sale: { soldAt: "asc" } } }) : [];
  const branches = new Map((await ctx.db.branch.findMany()).map((b) => [b.id, b.name]));
  const tz = ctx.settings.timezone;
  return (
    <div>
      <PageHeader title="Serial number & warranty lookup" description="Scan or type a serial / IMEI to see where the unit is, who bought it and whether it's under warranty." />
      <div className="space-y-4 p-6">
        <form>
          <input name="q" defaultValue={q} autoFocus placeholder="Serial number or IMEI" className={`${inputCls} max-w-md font-mono`} />
        </form>
        {q && units.length === 0 && <p className="text-sm text-slate-500">No unit with that serial number.</p>}
        {units.map((u) => {
          const sales = saleLines.filter((l) => l.serial === u.serial && l.itemId === u.itemId);
          const lastSale = sales.filter((l) => l.sale.kind === "SALE").at(-1);
          return (
            <Card key={u.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-mono text-lg">{u.serial}</div>
                  <Link href={`/app/inventory/items/${u.itemId}`} className="font-medium text-indigo-600">
                    {u.item.name}
                  </Link>
                  <div className="text-sm text-slate-500">
                    {u.branch?.name}
                    {ctx.can("inventory.viewCost") && ` · cost ${formatMoney(u.cost)}`}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Badge tone={SERIAL_STATUS[u.status].tone}>{SERIAL_STATUS[u.status].label}</Badge>
                  {warrantyBadge(u.warrantyEnd)}
                </div>
              </div>
              {u.status === "SOLD" && lastSale && (
                <div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm">
                  Sold {dateOnly(lastSale.sale.soldAt, tz)} on receipt{" "}
                  {ctx.can("pos.viewSales") ? (
                    <Link href={`/app/pos/sales/${lastSale.saleId}`} className="font-medium text-indigo-600">
                      {lastSale.sale.receiptNo}
                    </Link>
                  ) : (
                    lastSale.sale.receiptNo
                  )}
                  {lastSale.sale.customerName && ` to ${lastSale.sale.customerName}`}
                  {lastSale.sale.customerPhone && ` (${lastSale.sale.customerPhone})`} for {formatMoney(lastSale.lineTotal)}.
                  {u.warrantyStart && u.warrantyEnd && ` Warranty ${dateOnly(u.warrantyStart, tz)} – ${dateOnly(u.warrantyEnd, tz)}.`}
                </div>
              )}
              <ol className="mt-3 space-y-1 border-l-2 border-slate-200 pl-4 text-sm">
                {moves
                  .filter((m) => m.serial === u.serial && m.itemId === u.itemId)
                  .map((m) => (
                    <li key={m.id} className="text-slate-600">
                      <span className="text-slate-400">{dateTime(m.createdAt, tz)}</span> · {m.kind.replace("_", " ").toLowerCase()} · {branches.get(m.branchId)} · {m.refNo}
                      {m.note && ` · ${m.note}`}
                    </li>
                  ))}
              </ol>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
