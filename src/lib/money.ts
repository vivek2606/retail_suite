// Money. Arithmetic is done in whole kobo (integers) so totals never drift;
// the database stores naira with two decimals.

type DecimalLike = { toString(): string } | number | string | null | undefined;

export const toKobo = (v: DecimalLike): number => Math.round(Number(v ?? 0) * 100);
export const fromKobo = (k: number): string => (k / 100).toFixed(2); // for Prisma Decimal fields
export const nairaToKobo = (s: string): number => {
  const n = Number(String(s).replace(/[,\s₦]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
};

const fmt = new Intl.NumberFormat("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// "₦12,500.00"
export const naira = (kobo: number) => `${kobo < 0 ? "-" : ""}₦${fmt.format(Math.abs(kobo) / 100)}`;
export const formatMoney = (v: DecimalLike) => naira(toKobo(v));
