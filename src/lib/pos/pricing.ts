// How a bill adds up. Used by the till (in the browser, also offline) and
// again by the server when the sale arrives, so both always agree.
// All amounts in kobo.

export type TaxSettings = { vatRatePct: number; pricesIncludeVat: boolean };
export type PriceLine = { unitPrice: number; qty: number; discount: number; vatExempt?: boolean };
export type PricedLine = PriceLine & { gross: number; lineTotal: number; vatAmount: number };

export function priceLine(l: PriceLine, t: TaxSettings): PricedLine {
  const gross = l.unitPrice * l.qty;
  const net = gross - l.discount;
  const rate = l.vatExempt ? 0 : t.vatRatePct;
  if (t.pricesIncludeVat) return { ...l, gross, lineTotal: net, vatAmount: Math.round((net * rate) / (100 + rate)) };
  const vat = Math.round((net * rate) / 100);
  return { ...l, gross, lineTotal: net + vat, vatAmount: vat };
}

export function priceSale(lines: PriceLine[], t: TaxSettings) {
  const priced = lines.map((l) => priceLine(l, t));
  const sum = (f: (l: PricedLine) => number) => priced.reduce((a, l) => a + f(l), 0);
  return { lines: priced, subtotal: sum((l) => l.gross), discountTotal: sum((l) => l.discount), vatTotal: sum((l) => l.vatAmount), total: sum((l) => l.lineTotal) };
}

// Discount on a line as a percentage of its price.
export const discountPct = (l: PriceLine) => (l.unitPrice * l.qty > 0 ? (l.discount * 100) / (l.unitPrice * l.qty) : 0);

// Lines whose discount goes past what a cashier may give alone.
export const needsApproval = (lines: PriceLine[], maxPct: number) => lines.some((l) => l.discount > 0 && discountPct(l) > maxPct + 1e-9);

// Refund for part of a sold line: the same share of what was paid.
export const refundShare = (soldQty: number, soldTotal: number, soldVat: number, qty: number) => ({
  lineTotal: Math.round((soldTotal * qty) / soldQty),
  vatAmount: Math.round((soldVat * qty) / soldQty),
});

export const formatReceiptNo = (tillCode: string, seq: number) => `${tillCode}-${String(seq).padStart(6, "0")}`;
