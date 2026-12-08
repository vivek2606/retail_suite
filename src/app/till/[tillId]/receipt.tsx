import { naira } from "@/lib/money";
import type { Catalogue } from "@/lib/pos/catalogue";
import type { LocalReceipt } from "./till-store";

// A printed receipt. A4 for an office (laser) printer, 80mm / 58mm for
// thermal receipt printers. Printed with the browser's print (Ctrl+P).

const METHOD: Record<string, string> = { CASH: "Cash", CARD: "Card (POS)", TRANSFER: "Bank transfer", OTHER: "Other" };
export const methodLabel = (m: string) => METHOD[m] ?? m;

export function addMonths(iso: string, months: number) {
  const d = new Date(iso);
  d.setMonth(d.getMonth() + months);
  return d;
}

export function Receipt({ r, c, paper }: { r: LocalReceipt; c: Catalogue; paper: "A4" | "80mm" | "58mm" }) {
  const tz = c.settings.timezone;
  const when = new Date(r.at).toLocaleString("en-GB", { timeZone: tz, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const dateOf = (d: Date) => d.toLocaleDateString("en-GB", { timeZone: tz, day: "numeric", month: "short", year: "numeric" });
  const isReturn = r.kind === "RETURN";
  const narrow = paper !== "A4";
  const warranties = r.lines.filter((l) => l.serial && l.warrantyMonths > 0 && !isReturn);

  return (
    <div className={narrow ? `receipt-narrow mx-auto font-mono text-[11px] leading-snug text-black ${paper === "58mm" ? "w-[48mm]" : "w-[72mm]"}` : "receipt-a4 mx-auto max-w-[180mm] text-[12px] text-black"}>
      <div className={narrow ? "text-center" : "flex items-start justify-between border-b-2 border-black pb-3"}>
        <div>
          {c.business.logoUrl && !narrow && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={c.business.logoUrl} alt="" className="mb-2 h-12 object-contain" />
          )}
          <div className={narrow ? "text-[13px] font-bold" : "text-xl font-bold"}>{c.business.appName}</div>
          {c.business.name !== c.business.appName && <div>{c.business.name}</div>}
          <div>{c.till.branchName}</div>
          {c.till.branchAddress && <div>{c.till.branchAddress}</div>}
          {c.till.branchPhone && <div>Tel: {c.till.branchPhone}</div>}
        </div>
        <div className={narrow ? "mt-2 border-y border-dashed border-black py-1" : "text-right"}>
          <div className={narrow ? "font-bold" : "text-lg font-bold"}>{isReturn ? "REFUND RECEIPT" : "SALES RECEIPT"}</div>
          <div>No: {r.receiptNo}</div>
          <div>{when}</div>
          <div>
            Till {c.till.code} · {r.cashierName}
          </div>
          {isReturn && r.originalReceiptNo && <div>For receipt {r.originalReceiptNo}</div>}
        </div>
      </div>

      {r.customer && (r.customer.name || r.customer.phone) && (
        <div className={narrow ? "mt-1" : "mt-3"}>
          Customer: {r.customer.name} {r.customer.phone && `(${r.customer.phone})`}
        </div>
      )}

      <table className={`w-full ${narrow ? "mt-1" : "mt-4"}`}>
        {!narrow && (
          <thead>
            <tr className="border-b border-black text-left">
              <th className="py-1">Item</th>
              <th className="py-1 text-right">Qty</th>
              <th className="py-1 text-right">Price</th>
              <th className="py-1 text-right">Discount</th>
              <th className="py-1 text-right">Amount</th>
            </tr>
          </thead>
        )}
        <tbody>
          {r.lines.map((l, i) =>
            narrow ? (
              <tr key={i} className="align-top">
                <td className="pb-1">
                  <div>{l.name}</div>
                  {l.serial && <div>S/N {l.serial}</div>}
                  <div className="flex justify-between">
                    <span>
                      {l.qty} x {naira(l.unitPrice)}
                      {l.discount > 0 && ` -${naira(l.discount)}`}
                    </span>
                    <span>{naira(l.lineTotal)}</span>
                  </div>
                </td>
              </tr>
            ) : (
              <tr key={i} className="border-b border-gray-300 align-top">
                <td className="py-1.5">
                  {l.name}
                  <span className="text-gray-600"> · {l.sku}</span>
                  {l.serial && <div className="text-gray-700">Serial / IMEI: {l.serial}</div>}
                </td>
                <td className="py-1.5 text-right">{l.qty}</td>
                <td className="py-1.5 text-right">{naira(l.unitPrice)}</td>
                <td className="py-1.5 text-right">{l.discount > 0 ? naira(l.discount) : ""}</td>
                <td className="py-1.5 text-right">{naira(l.lineTotal)}</td>
              </tr>
            ),
          )}
        </tbody>
      </table>

      <div className={narrow ? "mt-1 border-t border-dashed border-black pt-1" : "ml-auto mt-3 w-72"}>
        {r.discountTotal > 0 && <Row k="Discount" v={`-${naira(r.discountTotal)}`} />}
        <Row k={isReturn ? "TOTAL REFUNDED" : "TOTAL"} v={naira(r.total)} bold />
        <Row k={c.settings.pricesIncludeVat ? `VAT ${c.settings.vatRatePct}% included` : `VAT ${c.settings.vatRatePct}%`} v={naira(r.vatTotal)} />
        <div className={narrow ? "mt-1 border-t border-dashed border-black pt-1" : "mt-2 border-t border-gray-400 pt-2"}>
          {r.payments.map((p, i) => (
            <Row key={i} k={`${isReturn ? "Refund" : "Paid"}: ${methodLabel(p.method)}${p.reference ? ` (${p.reference})` : ""}`} v={naira(p.method === "CASH" && r.tendered ? r.tendered : p.amount)} />
          ))}
          {r.changeGiven > 0 && <Row k="Change" v={naira(r.changeGiven)} />}
        </div>
        {r.approvedByName && <div className="mt-1">Discount approved by {r.approvedByName}</div>}
        {r.reason && <div className="mt-1">Reason: {r.reason}</div>}
      </div>

      {warranties.length > 0 && (
        <div className={narrow ? "mt-2 border-t border-dashed border-black pt-1" : "mt-5 rounded border border-black p-3"}>
          <div className="font-bold">Warranty</div>
          {warranties.map((l, i) => (
            <div key={i}>
              {l.name} ({l.serial}): {l.warrantyMonths} months, {dateOf(new Date(r.at))} to {dateOf(addMonths(r.at, l.warrantyMonths))}. Keep this receipt.
            </div>
          ))}
        </div>
      )}

      <div className={narrow ? "mt-2 text-center" : "mt-6 border-t border-gray-400 pt-2 text-center"}>{c.settings.receiptFooter}</div>
      {!narrow && <div className="mt-8 grid grid-cols-2 gap-10 text-center text-gray-600"><div className="border-t border-gray-500 pt-1">Customer&apos;s signature</div><div className="border-t border-gray-500 pt-1">For {c.business.appName}</div></div>}
    </div>
  );
}

function Row({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${bold ? "text-[1.15em] font-bold" : ""}`}>
      <span>{k}</span>
      <span className="whitespace-nowrap">{v}</span>
    </div>
  );
}

// Page size for the browser's print dialog.
export function PrintStyle({ paper }: { paper: "A4" | "80mm" | "58mm" }) {
  const size = paper === "A4" ? "A4; margin: 12mm" : `${paper} auto; margin: 2mm`;
  return (
    <style>{`@media print {
  @page { size: ${size}; }
  body * { visibility: hidden !important; }
  #print-area, #print-area * { visibility: visible !important; }
  #print-area { position: absolute; left: 0; top: 0; width: 100%; }
}`}</style>
  );
}
