import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/session";
import { tenantTx } from "@/lib/db";
import { naira, toKobo } from "@/lib/money";
import { sessionSummary } from "@/lib/pos/server";
import { PrintButton } from "@/components/print-button";
import { Card, PageHeader } from "@/components/ui";
import { dateTime } from "@/app/app/inventory/format";
import { methodLabel } from "@/app/till/[tillId]/receipt";

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("pos.viewSales");
  const { id } = await params;
  const found = await ctx.db.tillSession.findUnique({ where: { id }, include: { till: true } });
  if (!found || !ctx.inBranch(found.branchId)) notFound();
  const s = await tenantTx(ctx.tenant.id, (tx) => sessionSummary(tx, id));
  const tz = ctx.settings.timezone;
  const counted = found.countedCash ? toKobo(found.countedCash) : null;
  const rows: [string, string, boolean?][] = [
    [`Sales (${s.salesCount})`, naira(s.salesTotal)],
    [`Refunds (${s.returnsCount})`, `-${naira(s.refundsTotal)}`],
    ["Net takings", naira(s.net), true],
    ["Discounts given", naira(s.discounts)],
    ["VAT in net takings", naira(s.vat)],
    ...Object.entries(s.byMethod).map(([m, v]) => [methodLabel(m), `${naira(v.sales)}${v.refunds ? ` (refunds ${naira(v.refunds)})` : ""}`] as [string, string]),
    ["Opening float", naira(toKobo(found.openingFloat))],
    ["Cash expected in drawer", naira(s.expectedCash), true],
    ...(counted !== null ? ([["Cash counted", naira(counted)], [counted - s.expectedCash < 0 ? "Cash short" : "Cash over", naira(Math.abs(counted - s.expectedCash)), true]] as [string, string, boolean][]) : []),
    ...(s.flagged ? ([["Sales flagged for checking", String(s.flagged)]] as [string, string][]) : []),
  ];
  return (
    <div>
      <PageHeader
        title={`${s.session.till.branch.name} · ${s.session.till.name}`}
        description={`Opened ${dateTime(found.openedAt, tz)} by ${found.openedByName}${found.closedAt ? ` · closed ${dateTime(found.closedAt, tz)} by ${found.closedByName}` : " · still open"}`}
        action={<PrintButton />}
      />
      <div className="p-6">
        <Card className="max-w-xl p-5" >
          <div id="print-area">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                {rows.map(([k, v, bold]) => (
                  <tr key={k} className={bold ? "font-semibold" : ""}>
                    <td className="py-2">{k}</td>
                    <td className="py-2 text-right tabular-nums">{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {found.closeNotes && <p className="mt-3 text-sm text-slate-600">Notes: {found.closeNotes}</p>}
          </div>
        </Card>
      </div>
    </div>
  );
}
