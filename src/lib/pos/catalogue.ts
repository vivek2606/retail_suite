// What GET /api/pos/catalogue returns (kept by the till in IndexedDB).
export type Catalogue = {
  generatedAt: string;
  till: { id: string; code: string; name: string; branchId: string; branchName: string; branchAddress: string | null; branchPhone: string | null; deviceId: string | null };
  business: { name: string; appName: string; color: string; logoUrl: string | null };
  settings: { vatRatePct: number; pricesIncludeVat: boolean; maxDiscountPct: number; receiptFooter: string; timezone: string };
  items: { id: string; sku: string; barcode: string | null; name: string; brand: string | null; category: string | null; price: number; vatExempt: boolean; isSerialised: boolean; warrantyMonths: number; stock: number }[];
  serials: Record<string, string[]>;
  approvers: { id: string; name: string; salt: string; hash: string }[];
  saleFields: { key: string; label: string; type: string; options: string[]; required: boolean }[];
  openSession: { id: string; openedAt: string; openingFloat: number; openedByName: string } | null;
};
export type CatalogueItem = Catalogue["items"][number];
