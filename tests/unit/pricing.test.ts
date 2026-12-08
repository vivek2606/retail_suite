import { expect, it } from "vitest";
import { needsApproval, priceSale, refundShare } from "@/lib/pos/pricing";

it("works out VAT inside VAT-inclusive prices", () => {
  const r = priceSale([{ unitPrice: 10750, qty: 2, discount: 0 }], { vatRatePct: 7.5, pricesIncludeVat: true });
  expect([r.total, r.vatTotal]).toEqual([21500, 1500]);
});

it("adds VAT on top when prices exclude it, and skips exempt items", () => {
  const r = priceSale([{ unitPrice: 10000, qty: 1, discount: 1000 }, { unitPrice: 5000, qty: 1, discount: 0, vatExempt: true }], { vatRatePct: 7.5, pricesIncludeVat: false });
  expect([r.subtotal, r.discountTotal, r.vatTotal, r.total]).toEqual([15000, 1000, 675, 14675]);
});

it("needs approval when any line's discount passes the limit", () => {
  expect(needsApproval([{ unitPrice: 10000, qty: 1, discount: 500 }], 5)).toBe(false);
  expect(needsApproval([{ unitPrice: 10000, qty: 1, discount: 501 }], 5)).toBe(true);
});

it("refunds the same share of what was paid", () => {
  expect(refundShare(3, 30001, 2093, 1)).toEqual({ lineTotal: 10000, vatAmount: 698 });
});
