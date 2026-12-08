import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/session";
import { formatMoney, naira, toKobo } from "@/lib/money";
import { PrintButton } from "@/components/print-button";
import { Card, PageHeader } from "@/components/ui";
import { PrintStyle, Receipt } from "@/app/till/[tillId]/receipt";
import type { Catalogue } from "@/lib/pos/catalogue";
import type { LocalReceipt } from "@/app/till/[tillId]/till-store";

export default async function SalePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ paper?: string }> }) {
  const ctx = await requirePermission("pos.viewSales");
  const { id } = await params;
  const paper = ((await searchParams).paper ?? "A4") as "A4" | "80mm" | "58mm";
  const s = await ctx.db.sale.findUnique({ where: { id }, include: { lines: true, payments: true, till: { include: { branch: true } }, originalSale: true, returns: true } });
  if (!s || !ctx.inBranch(s.branchId)) notFound();
  const c = {
    business: { name: ctx.tenant.name, appName: ctx.tenant.appName, color: ctx.tenant.primaryColor, logoUrl: ctx.tenant.logoUrl },
    till: { id: s.till.id, code: s.till.code, name: s.till.name, branchId: s.branchId, branchName: s.till.branch.name, branchAddress: s.till.branch.address, branchPhone: s.till.branch.phone, deviceId: null },
    settings: { vatRatePct: ctx.settings.vatRatePct, pricesIncludeVat: ctx.settings.pricesIncludeVat, maxDiscountPct: ctx.settings.maxDiscountPctWithoutApproval, receiptFooter: ctx.settings.receiptFooter, timezone: ctx.settings.timezone },
  } as Catalogue;
  const cash = s.payments.find((p) => p.method === "CASH");
  const r: LocalReceipt = {
    id: s.id,
    sessionId: s.sessionId,
    tillId: s.tillId,
    kind: s.kind,
    receiptNo: s.receiptNo,
    at: s.soldAt.toISOString(),
    cashierName: s.cashierName,
    customer: s.customerName || s.customerPhone ? { name: s.customerName ?? "", phone: s.customerPhone ?? "" } : null,
    lines: s.lines.map((l) => ({ name: l.name, sku: l.sku, serial: l.serial, qty: l.qty, unitPrice: toKobo(l.unitPrice), discount: toKobo(l.discount), lineTotal: toKobo(l.lineTotal), vatAmount: toKobo(l.vatAmount), warrantyMonths: l.warrantyMonths })),
    subtotal: toKobo(s.subtotal),
    discountTotal: toKobo(s.discountTotal),
    vatTotal: toKobo(s.vatTotal),
    total: toKobo(s.total),
    payments: s.payments.map((p) => ({ method: p.method, amount: toKobo(p.amount), reference: p.reference })),
    changeGiven: toKobo(s.changeGiven),
    tendered: cash ? toKobo(cash.amount) + toKobo(s.changeGiven) : undefined,
    approvedByName: s.approvedByName,
    originalReceiptNo: s.originalSale?.receiptNo,
    reason: s.reason ?? undefined,
  };
  const showCost = ctx.can("inventory.viewCost");
  return (
    <div>
      <PrintStyle paper={paper} />
      <PageHeader
        title={`${s.kind === "RETURN" ? "Refund" : "Receipt"} ${s.receiptNo}`}
        description={`${s.till.branch.name} · till ${s.till.code} · ${s.cashierName}${showCost && s.kind === "SALE" ? ` · cost ${formatMoney(s.costTotal)}, profit ${naira(toKobo(s.total) - toKobo(s.vatTotal) - toKobo(s.costTotal))} before VAT` : ""}`}
        action={
          <span className="flex items-center gap-2 print:hidden">
            {(["A4", "80mm", "58mm"] as const).map((p) => (
              <Link key={p} href={`?paper=${p}`} className={`rounded px-2 py-1 text-sm ${p === paper ? "bg-indigo-50 font-medium text-indigo-700" : "text-slate-600"}`}>
                {p}
              </Link>
            ))}
            <PrintButton label="Reprint" />
          </span>
        }
      />
      <div className="space-y-4 p-6">
        {s.flags.length > 0 && (
          <Card className="border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 print:hidden">
            <div className="font-semibold">Needs checking</div>
            <ul className="mt-1 list-disc pl-5">
              {s.flags.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </Card>
        )}
        {(s.originalSale || s.returns.length > 0) && (
          <p className="text-sm print:hidden">
            {s.originalSale && (
              <>
                Refund against{" "}
                <Link href={`/app/pos/sales/${s.originalSale.id}`} className="text-indigo-600">
                  {s.originalSale.receiptNo}
                </Link>
                .{" "}
              </>
            )}
            {s.returns.length > 0 && (
              <>
                Refunds on this sale:{" "}
                {s.returns.map((x) => (
                  <Link key={x.id} href={`/app/pos/sales/${x.id}`} className="mr-2 text-indigo-600">
                    {x.receiptNo}
                  </Link>
                ))}
              </>
            )}
          </p>
        )}
        <Card className="p-6">
          <div id="print-area">
            <Receipt r={r} c={c} paper={paper} />
          </div>
        </Card>
      </div>
    </div>
  );
}
