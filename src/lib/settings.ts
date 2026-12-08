import { z } from "zod";

// A client's own settings (Tenant.settings). Missing values take the
// defaults, so adding a setting never needs a data migration.
export const settingsSchema = z.object({
  currency: z.string().default("NGN"),
  vatRatePct: z.coerce.number().min(0).max(100).default(7.5),
  pricesIncludeVat: z.boolean().default(true),
  timezone: z.string().default("Africa/Lagos"),
  financialYearStartMonth: z.coerce.number().int().min(1).max(12).default(1),
  receiptFooter: z.string().max(500).default("Thank you for your patronage. Goods sold in good condition."),
  maxDiscountPctWithoutApproval: z.coerce.number().min(0).max(100).default(5),
});
export type Settings = z.infer<typeof settingsSchema>;

export function readSettings(raw: unknown): Settings {
  const parsed = settingsSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : settingsSchema.parse({});
}
